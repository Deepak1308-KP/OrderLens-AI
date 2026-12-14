from django.contrib import admin
from catalogue.models import Product, ProductVariant


class ProductVariantInline(admin.TabularInline):
    model = ProductVariant
    extra = 1


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = ("id", "name", "category", "brand", "sku", "base_price", "stock_quantity", "is_active")
    list_filter = ("category", "brand", "is_active")
    search_fields = ("name", "sku", "brand", "aliases")
    inlines = [ProductVariantInline]
