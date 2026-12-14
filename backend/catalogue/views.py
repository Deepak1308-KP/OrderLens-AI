from django.db import transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsVerifiedUser
from catalogue.models import Product, ProductVariant
from catalogue.serializers import (
    ProductCreateSerializer,
    ProductSerializer,
    ProductUpdateSerializer,
    normalize_size,
    normalize_text,
)


class ProductListCreateView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request):
        search = (request.query_params.get("search") or "").strip()
        category = (request.query_params.get("category") or "").strip()
        in_stock_only = request.query_params.get("in_stock_only", "false").lower() in ("1", "true", "yes")
        page = max(1, int(request.query_params.get("page", 1)))
        page_size = min(200, max(1, int(request.query_params.get("page_size", 24))))

        qs = Product.objects.prefetch_related("variants").filter(is_active=True)

        if category and category.lower() != "all":
            qs = qs.filter(category=category)
        if in_stock_only:
            qs = qs.filter(stock_quantity__gt=0)
        if search:
            qs = qs.filter(
                Q(name__icontains=search)
                | Q(brand__icontains=search)
                | Q(sku__icontains=search)
                | Q(aliases__icontains=search)
                | Q(category__icontains=search)
            )

        total = qs.count()
        offset = (page - 1) * page_size
        items = qs.order_by("category", "name")[offset : offset + page_size]

        categories = list(
            Product.objects.filter(is_active=True)
            .values_list("category", flat=True)
            .distinct()
            .order_by("category")
        )

        return Response(
            {
                "items": ProductSerializer(items, many=True).data,
                "total": total,
                "page": page,
                "page_size": page_size,
                "categories": categories,
            }
        )

    @transaction.atomic
    def post(self, request):
        serializer = ProductCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        sku = data["sku"].strip().upper()
        if Product.objects.filter(sku=sku).exists():
            return Response({"detail": f"SKU '{sku}' already exists."}, status=status.HTTP_409_CONFLICT)

        variants_in = data.get("variants") or []
        total_stock = sum(v.get("stock_quantity", 0) for v in variants_in) if variants_in else data.get("stock_quantity", 0)

        product = Product.objects.create(
            name=data["name"].strip(),
            normalized_name=normalize_text(data["name"]),
            category=data["category"].strip(),
            brand=data["brand"].strip(),
            sku=sku,
            description=data.get("description"),
            default_unit=data.get("default_unit", "pack").strip(),
            base_price=data["base_price"],
            stock_quantity=total_stock,
            aliases=data.get("aliases"),
            is_active=data.get("is_active", True),
        )

        has_default = any(v.get("is_default") for v in variants_in)
        for idx, v in enumerate(variants_in):
            size_label = (v.get("size_label") or "Standard").strip()
            norm_sz = normalize_size(size_label)
            var_sku = (v.get("sku") or f"{sku}-{norm_sz.upper() or idx + 1}").strip().upper()
            if ProductVariant.objects.filter(sku=var_sku).exists():
                transaction.set_rollback(True)
                return Response({"detail": f"Variant SKU '{var_sku}' already exists."}, status=status.HTTP_409_CONFLICT)
            ProductVariant.objects.create(
                product=product,
                size_label=size_label,
                normalized_size=norm_sz,
                packaging_type=(v.get("packaging_type") or product.default_unit).strip(),
                sku=var_sku,
                unit_price=v.get("unit_price", product.base_price),
                stock_quantity=v.get("stock_quantity", 0),
                is_default=bool(v.get("is_default")) or (idx == 0 and not has_default),
            )

        product = Product.objects.prefetch_related("variants").get(id=product.id)
        return Response(ProductSerializer(product).data, status=status.HTTP_201_CREATED)


class ProductDetailView(APIView):
    permission_classes = [IsVerifiedUser]

    def get(self, request, product_id: int):
        product = Product.objects.prefetch_related("variants").filter(id=product_id, is_active=True).first()
        if not product:
            return Response({"detail": "Product not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(ProductSerializer(product).data)

    @transaction.atomic
    def put(self, request, product_id: int):
        product = Product.objects.prefetch_related("variants").filter(id=product_id, is_active=True).first()
        if not product:
            return Response({"detail": "Product not found."}, status=status.HTTP_404_NOT_FOUND)

        serializer = ProductUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        if "sku" in data:
            new_sku = data["sku"].strip().upper()
            if Product.objects.filter(sku=new_sku).exclude(id=product_id).exists():
                return Response({"detail": f"SKU '{new_sku}' already exists."}, status=status.HTTP_409_CONFLICT)
            product.sku = new_sku

        if "name" in data:
            product.name = data["name"].strip()
            product.normalized_name = normalize_text(data["name"])
        if "category" in data:
            product.category = data["category"].strip()
        if "brand" in data:
            product.brand = data["brand"].strip()
        if "description" in data:
            product.description = data["description"]
        if "default_unit" in data:
            product.default_unit = data["default_unit"].strip()
        if "base_price" in data:
            product.base_price = data["base_price"]
        if "stock_quantity" in data:
            product.stock_quantity = data["stock_quantity"]
        if "aliases" in data:
            product.aliases = data["aliases"]
        if "is_active" in data:
            product.is_active = data["is_active"]

        if "variants" in data:
            existing_map = {v.id: v for v in product.variants.all()}
            keep_ids = set()
            for idx, v_in in enumerate(data["variants"]):
                vid = v_in.get("id")
                if vid and vid in existing_map:
                    v_obj = existing_map[vid]
                    if "size_label" in v_in:
                        v_obj.size_label = v_in["size_label"].strip()
                        v_obj.normalized_size = normalize_size(v_in["size_label"])
                    if "packaging_type" in v_in:
                        v_obj.packaging_type = v_in["packaging_type"].strip()
                    if v_in.get("sku"):
                        v_obj.sku = v_in["sku"].strip().upper()
                    if "unit_price" in v_in:
                        v_obj.unit_price = v_in["unit_price"]
                    if "stock_quantity" in v_in:
                        v_obj.stock_quantity = v_in["stock_quantity"]
                    if "is_default" in v_in:
                        v_obj.is_default = v_in["is_default"]
                    v_obj.save()
                    keep_ids.add(v_obj.id)
                else:
                    size_label = (v_in.get("size_label") or "Standard").strip()
                    norm_sz = normalize_size(size_label)
                    var_sku = (v_in.get("sku") or f"{product.sku}-{norm_sz.upper() or idx + 1}").strip().upper()
                    new_var = ProductVariant.objects.create(
                        product=product,
                        size_label=size_label,
                        normalized_size=norm_sz,
                        packaging_type=(v_in.get("packaging_type") or product.default_unit).strip(),
                        sku=var_sku,
                        unit_price=v_in.get("unit_price", product.base_price),
                        stock_quantity=v_in.get("stock_quantity", 0),
                        is_default=bool(v_in.get("is_default", False)),
                    )
                    keep_ids.add(new_var.id)

            for vid, v_obj in existing_map.items():
                if vid not in keep_ids:
                    v_obj.delete()

            variants_qs = product.variants.all()
            if variants_qs.exists():
                product.stock_quantity = sum(v.stock_quantity for v in variants_qs)

        product.save()
        product = Product.objects.prefetch_related("variants").get(id=product.id)
        return Response(ProductSerializer(product).data)

    def delete(self, request, product_id: int):
        product = Product.objects.filter(id=product_id, is_active=True).first()
        if not product:
            return Response({"detail": "Product not found."}, status=status.HTTP_404_NOT_FOUND)
        product.is_active = False
        product.save(update_fields=["is_active"])
        return Response(status=status.HTTP_204_NO_CONTENT)
