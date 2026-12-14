import json
import secrets
import time
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsVerifiedUser
from catalogue.models import Product
from orders.models import (
    AIProcessingResult,
    Notification,
    Order,
    OrderActivityLog,
    OrderItem,
    UploadedDocument,
)
from orders.serializers import (
    NotificationSerializer,
    OrderCreateSerializer,
    OrderSerializer,
    OrderStatusUpdateSerializer,
    OrderUpdateSerializer,
)
from orders.services.gemini_service import GeminiProcessingError, extract_order_with_gemini
from orders.services.image_service import (
    ImageValidationError,
    save_uploaded_images,
    transform_and_enhance_image,
    validate_and_load_image,
)
from orders.services.matching_service import match_extracted_order
from orders.services.notification_service import emit_user_notification
from orders.services.sample_orders_service import get_sample_file_path, get_sample_orders_list


def _generate_order_number() -> str:
    date_part = timezone.now().strftime("%Y%m%d")
    rand_part = secrets.token_hex(3).upper()
    return f"OL-{date_part}-{rand_part}"


def _build_job_response(job: AIProcessingResult, doc: UploadedDocument) -> dict:
    processed_filename = Path(doc.processed_path).name if doc.processed_path else None
    return {
        "job_id": job.id,
        "document_id": doc.id,
        "status": job.status,
        "model_name": job.model_name,
        "image_url": f"/uploads/{doc.stored_filename}",
        "processed_image_url": f"/uploads/{processed_filename}" if processed_filename else None,
        "raw_extracted_text": job.raw_extracted_text,
        "items": job.matched_items_json or [],
        "summary": job.summary_json,
        "error_message": job.error_message,
        "processing_ms": job.processing_ms,
        "created_at": job.created_at,
        "completed_at": job.completed_at,
    }


def _compute_order_metrics(items: list[dict], discount_amount: Decimal, tax_amount: Decimal) -> dict:
    subtotal = Decimal("0.00")
    matched = 0
    needs_conf = 0
    unmatched = 0

    for item in items:
        line_total = (Decimal(item["quantity"]) * Decimal(item["unit_price"])).quantize(Decimal("0.01"))
        subtotal += line_total
        if item.get("is_resolved") and item.get("match_status") == "matched":
            matched += 1
        elif item.get("match_status") in ("needs_confirmation", "missing_information"):
            needs_conf += 1
        else:
            unmatched += 1

    total = max(Decimal("0.00"), (subtotal + tax_amount - discount_amount).quantize(Decimal("0.01")))
    all_resolved = all(item.get("is_resolved") and Decimal(item["quantity"]) > 0 for item in items)
    return {
        "total_lines": len(items),
        "matched_lines": matched,
        "needs_confirmation_lines": needs_conf,
        "unmatched_lines": unmatched,
        "subtotal": subtotal.quantize(Decimal("0.01")),
        "total_amount": total,
        "all_resolved": all_resolved,
    }


def _replace_order_items(order: Order, items: list[dict]) -> None:
    order.items.all().delete()
    for idx, item in enumerate(items, start=1):
        line_total = (Decimal(item["quantity"]) * Decimal(item["unit_price"])).quantize(Decimal("0.01"))
        OrderItem.objects.create(
            order=order,
            line_number=idx,
            original_text=item["original_text"],
            extracted_product_name=item.get("extracted_product_name"),
            extracted_size=item.get("extracted_size"),
            extracted_unit=item.get("extracted_unit"),
            additional_notes=item.get("additional_notes"),
            product_id=item.get("product_id"),
            variant_id=item.get("variant_id"),
            product_name_snapshot=item["product_name_snapshot"],
            size_snapshot=item.get("size_snapshot"),
            sku_snapshot=item.get("sku_snapshot"),
            quantity=item["quantity"],
            unit=item.get("unit"),
            unit_price=item["unit_price"],
            line_total=line_total,
            confidence=item.get("confidence", 1.0),
            match_status=item.get("match_status", "matched"),
            is_resolved=item.get("is_resolved", True),
            was_manually_edited=item.get("was_manually_edited", False),
        )


class HealthCheckView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        return Response({"status": "healthy", "framework": "Django", "app": "OrderLens AI"})


class SampleOrderListView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request):
        return Response(get_sample_orders_list())


class ProcessOrderView(APIView):
    permission_classes = [IsVerifiedUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        uploaded_file = request.FILES.get("file")
        sample_id = request.data.get("sample_id")
        source_type = request.data.get("source_type", "upload")
        rotation_degrees = int(request.data.get("rotation_degrees", 0) or 0)
        crop_json = request.data.get("crop_json")
        enhance_raw = str(request.data.get("enhance_readability", "true")).lower()
        enhance_readability = enhance_raw in ("1", "true", "yes")

        if uploaded_file is None and not sample_id:
            return Response(
                {"detail": "Please upload an image file or select a sample handwritten order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        crop_box = None
        if crop_json:
            try:
                c = json.loads(crop_json)
                crop_box = (float(c["x"]), float(c["y"]), float(c["w"]), float(c["h"]))
            except (ValueError, KeyError, TypeError):
                return Response({"detail": "Invalid crop_json format."}, status=status.HTTP_400_BAD_REQUEST)

        if sample_id:
            try:
                sample_meta, sample_path = get_sample_file_path(sample_id)
            except FileNotFoundError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_404_NOT_FOUND)
            if not sample_path.exists():
                return Response(
                    {"detail": f"Sample image file '{sample_path.name}' not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            raw_bytes = sample_path.read_bytes()
            original_filename = sample_meta["filename"]
            content_type = "image/png"
            resolved_source = "sample"
        else:
            raw_bytes = uploaded_file.read()
            original_filename = uploaded_file.name or "order.jpg"
            content_type = uploaded_file.content_type or "image/jpeg"
            resolved_source = source_type if source_type in ("upload", "camera") else "upload"

        try:
            pil_img, ext = validate_and_load_image(raw_bytes, original_filename)
        except ImageValidationError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        display_img, enhanced_img = transform_and_enhance_image(
            pil_img,
            rotation_degrees=rotation_degrees,
            crop_box=crop_box,
            enhance_readability=enhance_readability,
        )
        saved = save_uploaded_images(display_img, enhanced_img, ext)

        doc = UploadedDocument.objects.create(
            user=request.user,
            original_filename=original_filename,
            stored_filename=str(saved["stored_filename"]),
            storage_path=str(saved["storage_path"]),
            processed_path=str(saved["processed_path"]),
            content_type=content_type,
            file_size_bytes=int(saved["file_size_bytes"]),
            width=int(saved["width"]),
            height=int(saved["height"]),
            source_type=resolved_source,
            sample_id=sample_id,
        )

        job = AIProcessingResult.objects.create(
            user=request.user,
            document=doc,
            status="processing",
        )

        started = time.perf_counter()
        try:
            extraction, model_name = extract_order_with_gemini(enhanced_img)
            matched_lines, summary = match_extracted_order(extraction)

            job.status = "completed"
            job.model_name = model_name
            job.raw_extracted_text = extraction.raw_text
            job.raw_json_response = extraction.model_dump()
            job.matched_items_json = [line.model_dump() for line in matched_lines]
            job.summary_json = summary.model_dump()
            job.processing_ms = int((time.perf_counter() - started) * 1000)
            job.completed_at = timezone.now()
            job.save()

            emit_user_notification(
                user_id=request.user.id,
                event_type="ai_processing_completed",
                title="Handwritten Order Processed",
                message=f"Extracted {summary.total_lines} lines ({summary.matched_lines} auto-matched).",
                payload={"job_id": job.id, "document_id": doc.id, "summary": summary.model_dump()},
            )
        except GeminiProcessingError as exc:
            job.status = "failed"
            job.error_message = str(exc)
            job.processing_ms = int((time.perf_counter() - started) * 1000)
            job.completed_at = timezone.now()
            job.save()

            emit_user_notification(
                user_id=request.user.id,
                event_type="ai_processing_failed",
                title="AI Processing Requires Attention",
                message=str(exc),
                payload={"job_id": job.id, "document_id": doc.id},
            )

        return Response(_build_job_response(job, doc), status=status.HTTP_200_OK)


class AIJobDetailView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request, job_id: int):
        job = AIProcessingResult.objects.select_related("document").filter(id=job_id, user=request.user).first()
        if not job:
            return Response({"detail": "AI processing job not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(_build_job_response(job, job.document))


class OrderListCreateView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request):
        search = (request.query_params.get("search") or "").strip()
        status_filter = (request.query_params.get("status") or "").strip()
        page = max(1, int(request.query_params.get("page", 1)))
        page_size = min(100, max(1, int(request.query_params.get("page_size", 20))))

        qs = (
            Order.objects.select_related("document")
            .prefetch_related("items", "activity_logs")
            .filter(user=request.user)
        )
        if status_filter and status_filter.lower() != "all":
            qs = qs.filter(status=status_filter)
        if search:
            qs = qs.filter(
                Q(order_number__icontains=search)
                | Q(customer_name__icontains=search)
                | Q(customer_phone__icontains=search)
                | Q(shop_note__icontains=search)
            )

        total = qs.count()
        offset = (page - 1) * page_size
        items = qs.order_by("-created_at")[offset : offset + page_size]

        return Response(
            {
                "items": OrderSerializer(items, many=True).data,
                "total": total,
                "page": page,
                "page_size": page_size,
            }
        )

    @transaction.atomic
    def post(self, request):
        serializer = OrderCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        doc_id = data.get("document_id")
        if doc_id:
            if not UploadedDocument.objects.filter(id=doc_id, user=request.user).exists():
                return Response({"detail": "Uploaded document not found."}, status=status.HTTP_404_NOT_FOUND)

        metrics = _compute_order_metrics(data["items"], data["discount_amount"], data["tax_amount"])
        if data["confirm_immediately"] and not metrics["all_resolved"]:
            return Response(
                {"detail": "Cannot confirm order while unresolved, missing-info, or unreadable lines remain."},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        now = timezone.now()
        confirm = data["confirm_immediately"]
        order_status = "confirmed" if confirm else "pending_review"

        order = Order.objects.create(
            order_number=_generate_order_number(),
            user=request.user,
            document_id=doc_id,
            ai_result_id=data.get("ai_result_id"),
            customer_name=(data.get("customer_name") or "").strip() or None,
            customer_phone=(data.get("customer_phone") or "").strip() or None,
            shop_note=data.get("shop_note"),
            status=order_status,
            total_lines=metrics["total_lines"],
            matched_lines=metrics["matched_lines"],
            needs_confirmation_lines=metrics["needs_confirmation_lines"],
            unmatched_lines=metrics["unmatched_lines"],
            subtotal=metrics["subtotal"],
            tax_amount=data["tax_amount"],
            discount_amount=data["discount_amount"],
            total_amount=metrics["total_amount"],
            is_confirmed=confirm,
            confirmed_at=now if confirm else None,
        )
        _replace_order_items(order, data["items"])

        OrderActivityLog.objects.create(
            order=order,
            user=request.user,
            action="order_confirmed" if confirm else "order_saved_draft",
            description=(
                f"Order {order.order_number} confirmed with {order.total_lines} item(s) totaling ₹{order.total_amount}."
                if confirm
                else f"Order {order.order_number} saved for review with {order.total_lines} item(s)."
            ),
            metadata_json={"total_amount": float(order.total_amount), "status": order_status},
        )

        order = Order.objects.select_related("document").prefetch_related("items", "activity_logs").get(id=order.id)
        event_name = "order_confirmed" if confirm else "order_created"
        emit_user_notification(
            user_id=request.user.id,
            event_type=event_name,
            title=f"Order {order.order_number} {'Confirmed' if confirm else 'Created'}",
            message=f"{order.total_lines} line(s) • Total ₹{order.total_amount}",
            payload={
                "order_id": order.id,
                "order_number": order.order_number,
                "status": order.status,
                "total_amount": float(order.total_amount),
            },
        )
        return Response(OrderSerializer(order).data, status=status.HTTP_201_CREATED)


class OrderDetailView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request, order_id: int):
        order = (
            Order.objects.select_related("document")
            .prefetch_related("items", "activity_logs")
            .filter(id=order_id, user=request.user)
            .first()
        )
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(OrderSerializer(order).data)

    @transaction.atomic
    def put(self, request, order_id: int):
        order = Order.objects.filter(id=order_id, user=request.user).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        if order.status in ("completed", "cancelled"):
            return Response(
                {"detail": f"Orders with status '{order.status}' cannot be edited."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        serializer = OrderUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if "customer_name" in data:
            order.customer_name = (data["customer_name"] or "").strip() or None
        if "customer_phone" in data:
            order.customer_phone = (data["customer_phone"] or "").strip() or None
        if "shop_note" in data:
            order.shop_note = data["shop_note"]
        if "discount_amount" in data:
            order.discount_amount = data["discount_amount"]
        if "tax_amount" in data:
            order.tax_amount = data["tax_amount"]

        if "items" in data:
            if not data["items"]:
                return Response({"detail": "Order must contain at least one item."}, status=status.HTTP_400_BAD_REQUEST)
            metrics = _compute_order_metrics(data["items"], order.discount_amount, order.tax_amount)
            if order.is_confirmed and not metrics["all_resolved"]:
                return Response(
                    {"detail": "Confirmed orders cannot contain unresolved lines."},
                    status=status.HTTP_422_UNPROCESSABLE_ENTITY,
                )
            _replace_order_items(order, data["items"])
            order.total_lines = metrics["total_lines"]
            order.matched_lines = metrics["matched_lines"]
            order.needs_confirmation_lines = metrics["needs_confirmation_lines"]
            order.unmatched_lines = metrics["unmatched_lines"]
            order.subtotal = metrics["subtotal"]
            order.total_amount = metrics["total_amount"]
        else:
            order.total_amount = max(
                Decimal("0.00"),
                (Decimal(order.subtotal) + Decimal(order.tax_amount) - Decimal(order.discount_amount)).quantize(Decimal("0.01")),
            )

        order.save()
        OrderActivityLog.objects.create(
            order=order,
            user=request.user,
            action="order_updated",
            description=f"Order {order.order_number} details updated (Total ₹{order.total_amount}).",
            metadata_json={"total_amount": float(order.total_amount)},
        )

        order = Order.objects.select_related("document").prefetch_related("items", "activity_logs").get(id=order.id)
        emit_user_notification(
            user_id=request.user.id,
            event_type="order_updated",
            title=f"Order {order.order_number} Updated",
            message=f"Updated total: ₹{order.total_amount}",
            payload={"order_id": order.id, "order_number": order.order_number, "status": order.status},
        )
        return Response(OrderSerializer(order).data)

    def delete(self, request, order_id: int):
        order = Order.objects.filter(id=order_id, user=request.user).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)
        order_number = order.order_number
        order.delete()
        emit_user_notification(
            user_id=request.user.id,
            event_type="order_deleted",
            title=f"Order {order_number} Deleted",
            message=f"Order {order_number} was removed.",
            payload={"order_id": order_id, "order_number": order_number},
        )
        return Response(status=status.HTTP_204_NO_CONTENT)


class OrderStatusUpdateView(APIView):
    permission_classes = [IsVerifiedUser]

    def patch(self, request, order_id: int):
        order = Order.objects.prefetch_related("items").filter(id=order_id, user=request.user).first()
        if not order:
            return Response({"detail": "Order not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]
        note = serializer.validated_data.get("note")

        if new_status == "confirmed":
            items = list(order.items.all())
            if not items or not all(item.is_resolved and item.quantity > 0 for item in items):
                return Response(
                    {"detail": "Resolve all order items before confirming the order."},
                    status=status.HTTP_422_UNPROCESSABLE_ENTITY,
                )
            order.is_confirmed = True
            if order.confirmed_at is None:
                order.confirmed_at = timezone.now()

        old_status = order.status
        order.status = new_status
        order.save()

        OrderActivityLog.objects.create(
            order=order,
            user=request.user,
            action="status_changed",
            description=f"Status changed from {old_status} to {new_status}." + (f" Note: {note}" if note else ""),
            metadata_json={"from": old_status, "to": new_status},
        )

        order = Order.objects.select_related("document").prefetch_related("items", "activity_logs").get(id=order.id)
        emit_user_notification(
            user_id=request.user.id,
            event_type="order_status_changed",
            title=f"Order {order.order_number} → {new_status.replace('_', ' ').title()}",
            message=f"Status updated from {old_status} to {new_status}.",
            payload={"order_id": order.id, "order_number": order.order_number, "status": order.status},
        )
        return Response(OrderSerializer(order).data)


class DashboardStatsView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request):
        now = timezone.now()
        today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        user_orders = list(Order.objects.filter(user=request.user))

        total_orders = len(user_orders)
        orders_today = sum(1 for o in user_orders if o.created_at >= today_start)
        pending_orders = sum(1 for o in user_orders if o.status == "pending_review")
        confirmed_orders = sum(1 for o in user_orders if o.status in ("confirmed", "packed"))
        completed_orders = sum(1 for o in user_orders if o.status == "completed")
        total_revenue = sum(float(o.total_amount or 0) for o in user_orders if o.status != "cancelled")
        revenue_today = sum(
            float(o.total_amount or 0)
            for o in user_orders
            if o.created_at >= today_start and o.status != "cancelled"
        )

        processing_orders = AIProcessingResult.objects.filter(
            user=request.user, status__in=["pending", "processing"]
        ).count()
        total_products = Product.objects.filter(is_active=True).count()
        low_stock_products = Product.objects.filter(is_active=True, stock_quantity__lt=50).count()

        sales_trend = []
        for days_ago in range(6, -1, -1):
            day_dt = today_start - timedelta(days=days_ago)
            next_day_dt = day_dt + timedelta(days=1)
            day_orders = [
                o
                for o in user_orders
                if day_dt <= o.created_at < next_day_dt and o.status != "cancelled"
            ]
            sales_trend.append(
                {
                    "date": day_dt.strftime("%b %d"),
                    "orders": len(day_orders),
                    "revenue": round(sum(float(o.total_amount or 0) for o in day_orders), 2),
                }
            )

        cat_rows = (
            Product.objects.filter(is_active=True)
            .values("category")
            .annotate(product_count=Count("id"), total_stock=Sum("stock_quantity"))
            .order_by("category")
        )
        ordered_rows = (
            OrderItem.objects.filter(order__user=request.user, product__isnull=False)
            .exclude(order__status="cancelled")
            .values("product__category")
            .annotate(units_ordered=Sum("quantity"))
        )
        ordered_map = {r["product__category"]: float(r["units_ordered"] or 0) for r in ordered_rows}

        category_stats = [
            {
                "category": row["category"],
                "product_count": int(row["product_count"] or 0),
                "total_stock": int(row["total_stock"] or 0),
                "units_ordered": ordered_map.get(row["category"], 0.0),
            }
            for row in cat_rows
        ]

        return Response(
            {
                "total_orders": total_orders,
                "orders_today": orders_today,
                "pending_orders": pending_orders,
                "confirmed_orders": confirmed_orders,
                "processing_orders": processing_orders,
                "completed_orders": completed_orders,
                "total_revenue": round(total_revenue, 2),
                "revenue_today": round(revenue_today, 2),
                "total_products": total_products,
                "low_stock_products": low_stock_products,
                "sales_trend": sales_trend,
                "category_stats": category_stats,
            }
        )


class DashboardRecentOrdersView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request):
        limit = min(30, max(1, int(request.query_params.get("limit", 8))))
        orders = (
            Order.objects.select_related("document")
            .prefetch_related("items", "activity_logs")
            .filter(user=request.user)
            .order_by("-created_at")[:limit]
        )
        logs = (
            OrderActivityLog.objects.select_related("order")
            .filter(order__user=request.user)
            .order_by("-created_at")[:12]
        )
        activity_timeline = [
            {
                "id": log.id,
                "order_id": log.order_id,
                "order_number": log.order.order_number,
                "action": log.action,
                "description": log.description,
                "created_at": log.created_at,
            }
            for log in logs
        ]
        return Response(
            {
                "recent_orders": OrderSerializer(orders, many=True).data,
                "activity_timeline": activity_timeline,
            }
        )


class NotificationListView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request):
        limit = min(50, max(1, int(request.query_params.get("limit", 20))))
        qs = Notification.objects.filter(user=request.user).order_by("-created_at")[:limit]
        return Response(NotificationSerializer(qs, many=True).data)


class NotificationReadView(APIView):
    permission_classes = [IsVerifiedUser]

    def patch(self, request, notification_id: int):
        notif = Notification.objects.filter(id=notification_id, user=request.user).first()
        if not notif:
            return Response({"detail": "Notification not found."}, status=status.HTTP_404_NOT_FOUND)
        notif.is_read = True
        notif.save(update_fields=["is_read"])
        return Response(NotificationSerializer(notif).data)


class NotificationReadAllView(APIView):
    permission_classes = [IsVerifiedUser]

    def post(self, request):
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"message": "All notifications marked as read."})
