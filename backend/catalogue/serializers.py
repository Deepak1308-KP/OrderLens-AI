from decimal import Decimal
import re
from rest_framework import serializers

from catalogue.models import Product, ProductVariant


def normalize_text(value: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (value or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_size(value: str) -> str:
    s = (value or "").lower().strip().replace(" ", "")
    s = s.replace("ltr", "l").replace("liter", "l").replace("litre", "l")
    s = s.replace("gms", "g").replace("gm", "g").replace("grams", "g").replace("gram", "g")
    s = s.replace("kgs", "kg").replace("kilogram", "kg")
    s = s.replace("mls", "ml")
    s = s.replace("pcs", "pc").replace("pieces", "pc")
    return s


class ProductVariantSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductVariant
        fields = [
            "id",
            "product_id",
            "size_label",
            "normalized_size",
            "packaging_type",
            "sku",
            "unit_price",
            "stock_quantity",
            "is_default",
        ]


class ProductSerializer(serializers.ModelSerializer):
    variants = ProductVariantSerializer(many=True, read_only=True)

    class Meta:
        model = Product
        fields = [
            "id",
            "name",
            "normalized_name",
            "category",
            "brand",
            "sku",
            "description",
            "default_unit",
            "base_price",
            "stock_quantity",
            "aliases",
            "is_active",
            "created_at",
            "updated_at",
            "variants",
        ]


class ProductVariantInputSerializer(serializers.Serializer):
    id = serializers.IntegerField(required=False, allow_null=True)
    size_label = serializers.CharField(max_length=60, required=False)
    packaging_type = serializers.CharField(max_length=50, required=False, default="pack")
    sku = serializers.CharField(max_length=100, required=False, allow_blank=True, allow_null=True)
    unit_price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), required=False)
    stock_quantity = serializers.IntegerField(min_value=0, required=False, default=0)
    is_default = serializers.BooleanField(required=False, default=False)


class ProductCreateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=180)
    category = serializers.CharField(min_length=2, max_length=100)
    brand = serializers.CharField(min_length=1, max_length=100)
    sku = serializers.CharField(min_length=2, max_length=80)
    description = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    default_unit = serializers.CharField(max_length=30, required=False, default="pack")
    base_price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"))
    stock_quantity = serializers.IntegerField(min_value=0, required=False, default=0)
    aliases = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    is_active = serializers.BooleanField(required=False, default=True)
    variants = ProductVariantInputSerializer(many=True, required=False, default=list)


class ProductUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(min_length=2, max_length=180, required=False)
    category = serializers.CharField(min_length=2, max_length=100, required=False)
    brand = serializers.CharField(min_length=1, max_length=100, required=False)
    sku = serializers.CharField(min_length=2, max_length=80, required=False)
    description = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    default_unit = serializers.CharField(max_length=30, required=False)
    base_price = serializers.DecimalField(max_digits=12, decimal_places=2, min_value=Decimal("0"), required=False)
    stock_quantity = serializers.IntegerField(min_value=0, required=False)
    aliases = serializers.CharField(required=False, allow_blank=True, allow_null=True)
    is_active = serializers.BooleanField(required=False)
    variants = ProductVariantInputSerializer(many=True, required=False)
