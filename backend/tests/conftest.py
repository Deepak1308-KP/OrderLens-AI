import os
from pathlib import Path

import pytest
from rest_framework.test import APIClient

BACKEND_DIR = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def test_settings(settings, tmp_path):
    settings.ENVIRONMENT = "test"
    settings.OTP_RESEND_COOLDOWN_SECONDS = 60
    settings.SMTP_CONSOLE_FALLBACK = True
    settings.UPLOAD_DIR = tmp_path / "uploads"
    settings.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    settings.CHANNEL_LAYERS = {
        "default": {
            "BACKEND": "channels.layers.InMemoryChannelLayer",
        }
    }


@pytest.fixture()
def api_client():
    return APIClient()


@pytest.fixture()
def seeded_catalogue(db):
    from catalogue.management.commands.seed_products import seed_products_data
    return seed_products_data()


@pytest.fixture()
def captured_otps(monkeypatch):
    sent: list[dict] = []

    def fake_send_otp_email(to_email: str, full_name: str, otp: str, purpose: str = "email_verification"):
        sent.append({"email": to_email, "full_name": full_name, "otp": otp, "purpose": purpose})
        return {"mode": "test_capture", "provider": "test"}

    import accounts.views as auth_views
    monkeypatch.setattr(auth_views, "send_otp_email", fake_send_otp_email)
    return sent


def register_and_verify_user(api_client: APIClient, captured_otps: list[dict], email: str, password: str = "StrongPass123!"):
    reg = api_client.post(
        "/api/auth/register",
        {
            "full_name": "Test Merchant",
            "email": email,
            "password": password,
            "confirm_password": password,
            "shop_name": "Test Kirana Store",
        },
        format="json",
    )
    assert reg.status_code == 201, reg.data
    otp = [x["otp"] for x in captured_otps if x["email"] == email][-1]
    ver = api_client.post("/api/auth/verify-email", {"email": email, "otp": otp}, format="json")
    assert ver.status_code == 200, ver.data
    return ver.data["access_token"], ver.data["user"]
