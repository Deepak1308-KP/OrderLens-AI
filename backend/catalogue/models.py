from django.db import models
from django.utils import timezone


class Product(models.Model):
    name = models.CharField(max_length=180, db_index=True)
    normalized_name = models.CharField(max_length=180, db_index=True)
    category = models.CharField(max_length=100, db_index=True)
    brand = models.CharField(max_length=100, db_index=True)
    sku = models.CharField(max_length=80, unique=True, db_index=True)
    description = models.TextField(null=True, blank=True)
    default_unit = models.CharField(max_length=30, default="pack")
    base_price = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    stock_quantity = models.IntegerField(default=0)
    aliases = models.TextField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "products"
        indexes = [
            models.Index(fields=["category", "is_active"], name="ix_products_category_active"),
        ]
        ordering = ["category", "name"]

    def __str__(self) -> str:
        return f"{self.name} ({self.sku})"


class ProductVariant(models.Model):
    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="variants")
    size_label = models.CharField(max_length=60)
    normalized_size = models.CharField(max_length=60, db_index=True)
    packaging_type = models.CharField(max_length=50, default="pack")
    sku = models.CharField(max_length=100, unique=True, db_index=True)
    unit_price = models.DecimalField(max_digits=12, decimal_places=2)
    stock_quantity = models.IntegerField(default=0)
    is_default = models.BooleanField(default=False)
    created_at = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "product_variants"
        indexes = [
            models.Index(fields=["product", "normalized_size"], name="ix_prod_variants_prod_size"),
        ]
        ordering = ["id"]

    def __str__(self) -> str:
        return f"{self.product.name} - {self.size_label}"
