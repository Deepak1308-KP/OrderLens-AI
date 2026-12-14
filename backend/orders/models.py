from django.conf import settings
from django.db import models
from django.utils import timezone

from catalogue.models import Product, ProductVariant


class UploadedDocument(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="uploaded_documents")
    original_filename = models.CharField(max_length=255)
    stored_filename = models.CharField(max_length=255, unique=True)
    storage_path = models.CharField(max_length=500)
    processed_path = models.CharField(max_length=500, null=True, blank=True)
    content_type = models.CharField(max_length=100)
    file_size_bytes = models.IntegerField()
    width = models.IntegerField(null=True, blank=True)
    height = models.IntegerField(null=True, blank=True)
    source_type = models.CharField(max_length=30, default="upload")
    sample_id = models.CharField(max_length=80, null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "uploaded_documents"


class AIProcessingResult(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="ai_results")
    document = models.ForeignKey(UploadedDocument, on_delete=models.CASCADE, related_name="ai_results")
    status = models.CharField(max_length=30, default="pending", db_index=True)
    model_name = models.CharField(max_length=80, null=True, blank=True)
    raw_extracted_text = models.TextField(null=True, blank=True)
    raw_json_response = models.JSONField(null=True, blank=True)
    matched_items_json = models.JSONField(null=True, blank=True)
    summary_json = models.JSONField(null=True, blank=True)
    error_message = models.TextField(null=True, blank=True)
    processing_ms = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "ai_processing_results"


class Order(models.Model):
    order_number = models.CharField(max_length=40, unique=True, db_index=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="orders")
    document = models.ForeignKey(UploadedDocument, on_delete=models.SET_NULL, null=True, blank=True, related_name="orders")
    ai_result = models.ForeignKey(AIProcessingResult, on_delete=models.SET_NULL, null=True, blank=True, related_name="orders")

    customer_name = models.CharField(max_length=150, null=True, blank=True)
    customer_phone = models.CharField(max_length=30, null=True, blank=True)
    shop_note = models.TextField(null=True, blank=True)

    status = models.CharField(max_length=30, default="pending_review", db_index=True)

    total_lines = models.IntegerField(default=0)
    matched_lines = models.IntegerField(default=0)
    needs_confirmation_lines = models.IntegerField(default=0)
    unmatched_lines = models.IntegerField(default=0)

    subtotal = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    tax_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    discount_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    total_amount = models.DecimalField(max_digits=12, decimal_places=2, default=0)

    is_confirmed = models.BooleanField(default=False)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "orders"
        indexes = [
            models.Index(fields=["user", "status", "created_at"], name="ix_orders_user_status_created"),
        ]
        ordering = ["-created_at"]


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    line_number = models.IntegerField(default=1)

    original_text = models.CharField(max_length=255)
    extracted_product_name = models.CharField(max_length=180, null=True, blank=True)
    extracted_size = models.CharField(max_length=60, null=True, blank=True)
    extracted_unit = models.CharField(max_length=40, null=True, blank=True)
    additional_notes = models.CharField(max_length=255, null=True, blank=True)

    product = models.ForeignKey(Product, on_delete=models.SET_NULL, null=True, blank=True, related_name="order_items")
    variant = models.ForeignKey(ProductVariant, on_delete=models.SET_NULL, null=True, blank=True, related_name="order_items")
    product_name_snapshot = models.CharField(max_length=180)
    size_snapshot = models.CharField(max_length=60, null=True, blank=True)
    sku_snapshot = models.CharField(max_length=100, null=True, blank=True)

    quantity = models.DecimalField(max_digits=10, decimal_places=2, default=1)
    unit = models.CharField(max_length=40, null=True, blank=True)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    line_total = models.DecimalField(max_digits=12, decimal_places=2, default=0)

    confidence = models.FloatField(default=0.0)
    match_status = models.CharField(max_length=40, default="matched")
    is_resolved = models.BooleanField(default=True)
    was_manually_edited = models.BooleanField(default=False)

    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "order_items"
        ordering = ["line_number", "id"]


class OrderActivityLog(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="activity_logs")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    action = models.CharField(max_length=60)
    description = models.TextField()
    metadata_json = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "order_activity_logs"
        ordering = ["-created_at"]


class Notification(models.Model):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications")
    event_type = models.CharField(max_length=60)
    title = models.CharField(max_length=180)
    message = models.TextField()
    payload_json = models.JSONField(null=True, blank=True)
    is_read = models.BooleanField(default=False, db_index=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        db_table = "notifications"
        ordering = ["-created_at"]
