from decimal import Decimal
from rest_framework import serializers

from orders.models import Notification, Order, OrderActivityLog, OrderItem


class OrderItemInputSerializer(serializers.Serializer):
    line_number = serializers.IntegerField(min_value=1, default=1)
    original_text = serializers.CharField(min_length=1, max_length=255)
    extracted_product_name = serializers.CharField(max_length=180, required=False, allow_blank=True, allow_null=True)
    extracted_size = serializers.CharField(max_length=60, required=False, allow_blank=True, allow_null=True)
    extracted_unit = serializers.CharField(max_length=40, required=False, allow_blank=True, allow_null=True)
    additional_notes = serializers.CharField(max_length=255, required=False, allow_blank=True, allow_null=True)
    product_id = serializers.IntegerField(required=False, allow_null=True)
    variant_id = serializers.IntegerField(required=False, allow_null=True)
    product_name_snapshot = serializers.CharField(min_length=1, max_length=180)
    size_snapshot = serializers.CharField(max_length=60, required=False, allow_blank=True, allow_null=True)
    sku_snapshot = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
    quantity = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("0.01"))
    unit = serializers.CharField(max_length=40, required=False, allow_blank=True, allow_null=True)
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"))
    confidence = serializers.FloatField(min_value=0.0, max_value=1.0, default=1.0)
    match_status = serializers.ChoiceField(
        choices=["matched", "needs_confirmation", "missing_information", "product_not_found", "unreadable"],
        default="matched",
    )
    is_resolved = serializers.BooleanField(default=True)
    was_manually_edited = serializers.BooleanField(default=False)


class OrderCreateSerializer(serializers.Serializer):
    document_id = serializers.IntegerField(required=False, allow_null=True)
    ai_result_id = serializers.IntegerField(required=False, allow_null=True)
    customer_name = serializers.CharField(max_length=150, required=False, allow_blank=True, allow_null=True)
    customer_phone = serializers.CharField(max_length=30, required=False, allow_blank=True, allow_null=True)
    shop_note = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    discount_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), default=Decimal("0.00"))
    tax_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), default=Decimal("0.00"))
    confirm_immediately = serializers.BooleanField(default=True)
    items = OrderItemInputSerializer(many=True, min_length=1)


class OrderUpdateSerializer(serializers.Serializer):
    customer_name = serializers.CharField(max_length=150, required=False, allow_blank=True, allow_null=True)
    customer_phone = serializers.CharField(max_length=30, required=False, allow_blank=True, allow_null=True)
    shop_note = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    discount_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), required=False)
    tax_amount = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), required=False)
    items = OrderItemInputSerializer(many=True, required=False)


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=["processing", "pending_review", "confirmed", "packed", "completed", "cancelled"]
    )
    note = serializers.CharField(max_length=255, required=False, allow_blank=True, allow_null=True)


class OrderItemSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(read_only=True)
    variant_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "order_id",
            "line_number",
            "original_text",
            "extracted_product_name",
            "extracted_size",
            "extracted_unit",
            "additional_notes",
            "product_id",
            "variant_id",
            "product_name_snapshot",
            "size_snapshot",
            "sku_snapshot",
            "quantity",
            "unit",
            "unit_price",
            "line_total",
            "confidence",
            "match_status",
            "is_resolved",
            "was_manually_edited",
        ]


class OrderActivityLogSerializer(serializers.ModelSerializer):
    user_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = OrderActivityLog
        fields = ["id", "order_id", "user_id", "action", "description", "metadata_json", "created_at"]


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    activity_logs = OrderActivityLogSerializer(many=True, read_only=True)
    document_image_url = serializers.SerializerMethodField()
    user_id = serializers.IntegerField(read_only=True)
    document_id = serializers.IntegerField(read_only=True)
    ai_result_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "user_id",
            "document_id",
            "ai_result_id",
            "document_image_url",
            "customer_name",
            "customer_phone",
            "shop_note",
            "status",
            "total_lines",
            "matched_lines",
            "needs_confirmation_lines",
            "unmatched_lines",
            "subtotal",
            "tax_amount",
            "discount_amount",
            "total_amount",
            "is_confirmed",
            "confirmed_at",
            "created_at",
            "updated_at",
            "items",
            "activity_logs",
        ]

    def get_document_image_url(self, obj: Order):
        if obj.document:
            return f"/uploads/{obj.document.stored_filename}"
        return None


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ["id", "event_type", "title", "message", "payload_json", "is_read", "created_at"]
