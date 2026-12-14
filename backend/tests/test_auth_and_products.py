from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework_simplejwt.tokens import AccessToken

from accounts.models import EmailVerification, User
from catalogue.models import Product
from tests.conftest import register_and_verify_user

pytestmark = pytest.mark.django_db


def test_registration_password_mismatch_rejected(api_client):
    resp = api_client.post(
        "/api/auth/register",
        {
            "full_name": "Mismatch User",
            "email": "mismatch@example.com",
            "password": "Password123!",
            "confirm_password": "DifferentPassword!",
        },
        format="json",
    )
    assert resp.status_code == 400


def test_unverified_user_cannot_login_or_access_protected_routes(api_client, captured_otps):
    email = "unverified@example.com"
    reg = api_client.post(
        "/api/auth/register",
        {
            "full_name": "Unverified User",
            "email": email,
            "password": "Password123!",
            "confirm_password": "Password123!",
        },
        format="json",
    )
    assert reg.status_code == 201

    user = User.objects.get(email=email)
    assert user.password != "Password123!"
    otp_record = EmailVerification.objects.filter(user=user).first()
    assert otp_record is not None
    raw_otp = captured_otps[-1]["otp"]
    assert otp_record.otp_hash != raw_otp

    # Login rejected while unverified
    login_resp = api_client.post("/api/auth/login", {"email": email, "password": "Password123!"}, format="json")
    assert login_resp.status_code == 403
    assert "EMAIL_NOT_VERIFIED" in login_resp.data["detail"]

    # Even with a valid JWT token, verified-only routes must reject unverified accounts
    token = str(AccessToken.for_user(user))
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    orders_resp = api_client.get("/api/orders")
    assert orders_resp.status_code == 403


def test_otp_expiry_and_resend_cooldown(api_client, captured_otps):
    email = "otpflow@example.com"
    api_client.post(
        "/api/auth/register",
        {
            "full_name": "OTP User",
            "email": email,
            "password": "Password123!",
            "confirm_password": "Password123!",
        },
        format="json",
    )
    otp = captured_otps[-1]["otp"]

    # Immediate resend hits cooldown
    resend_early = api_client.post("/api/auth/resend-otp", {"email": email, "purpose": "email_verification"}, format="json")
    assert resend_early.status_code == 429

    # Expire OTP manually in DB and verify rejection
    user = User.objects.get(email=email)
    rec = EmailVerification.objects.filter(user=user).first()
    rec.expires_at = timezone.now() - timedelta(minutes=1)
    rec.last_sent_at = timezone.now() - timedelta(minutes=2)
    rec.save()

    verify_expired = api_client.post("/api/auth/verify-email", {"email": email, "otp": otp}, format="json")
    assert verify_expired.status_code == 400
    assert "expired" in verify_expired.data["detail"].lower()

    # Now resend succeeds and verification passes
    resend_ok = api_client.post("/api/auth/resend-otp", {"email": email, "purpose": "email_verification"}, format="json")
    assert resend_ok.status_code == 200
    new_otp = captured_otps[-1]["otp"]
    verify_ok = api_client.post("/api/auth/verify-email", {"email": email, "otp": new_otp}, format="json")
    assert verify_ok.status_code == 200
    assert verify_ok.data["user"]["is_verified"] is True


def test_password_reset_and_profile_update(api_client, captured_otps):
    email = "resetuser@example.com"
    token, _ = register_and_verify_user(api_client, captured_otps, email)
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    upd = api_client.put(
        "/api/auth/me",
        {"full_name": "Updated Store Owner", "shop_name": "Emerald Mart"},
        format="json",
    )
    assert upd.status_code == 200
    assert upd.data["shop_name"] == "Emerald Mart"

    fp = api_client.post("/api/auth/forgot-password", {"email": email}, format="json")
    assert fp.status_code == 200
    reset_otp = captured_otps[-1]["otp"]

    rp = api_client.post(
        "/api/auth/reset-password",
        {
            "email": email,
            "otp": reset_otp,
            "new_password": "NewPassword999!",
            "confirm_password": "NewPassword999!",
        },
        format="json",
    )
    assert rp.status_code == 200

    api_client.credentials()
    login_ok = api_client.post("/api/auth/login", {"email": email, "password": "NewPassword999!"}, format="json")
    assert login_ok.status_code == 200


def test_seeded_catalogue_has_at_least_50_products_and_crud(api_client, seeded_catalogue, captured_otps):
    assert Product.objects.filter(is_active=True).count() >= 50

    token, _ = register_and_verify_user(api_client, captured_otps, "catalogue@example.com")
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    res = api_client.get("/api/products?search=Parle-G")
    assert res.status_code == 200
    assert len(res.data["items"]) >= 1

    created = api_client.post(
        "/api/products",
        {
            "name": "Test Premium Tea",
            "category": "Beverages & Dairy",
            "brand": "TestBrand",
            "sku": "TST-TEA-01",
            "default_unit": "pack",
            "base_price": 120.0,
            "stock_quantity": 40,
            "variants": [
                {"size_label": "250g", "packaging_type": "pack", "unit_price": 120.0, "stock_quantity": 40, "is_default": True}
            ],
        },
        format="json",
    )
    assert created.status_code == 201
    prod_id = created.data["id"]

    updated = api_client.put(
        f"/api/products/{prod_id}",
        {"name": "Test Premium Assam Tea", "base_price": 135.0},
        format="json",
    )
    assert updated.status_code == 200
    assert updated.data["name"] == "Test Premium Assam Tea"

    deleted = api_client.delete(f"/api/products/{prod_id}")
    assert deleted.status_code == 204
    missing = api_client.get(f"/api/products/{prod_id}")
    assert missing.status_code == 404
