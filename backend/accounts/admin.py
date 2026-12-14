from django.contrib import admin
from accounts.models import EmailVerification, User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    list_display = ("id", "email", "full_name", "shop_name", "is_verified", "is_active", "created_at")
    search_fields = ("email", "full_name", "shop_name")
    list_filter = ("is_verified", "is_active", "role")


@admin.register(EmailVerification)
class EmailVerificationAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "purpose", "attempts", "expires_at", "consumed_at")
    list_filter = ("purpose",)
