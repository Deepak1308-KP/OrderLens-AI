import hashlib
import hmac
import logging
import secrets
import smtplib
from datetime import timedelta
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Optional

from django.conf import settings
from django.utils import timezone
from rest_framework.throttling import SimpleRateThrottle

from accounts.models import EmailVerification, User

logger = logging.getLogger("orderlens.email")


class EmailDeliveryError(Exception):
    pass


class AuthLoginThrottle(SimpleRateThrottle):
    scope = "auth_login"

    def get_cache_key(self, request, view):
        if getattr(settings, "ENVIRONMENT", "development") == "test":
            return None
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class OTPThrottle(SimpleRateThrottle):
    scope = "otp"

    def get_cache_key(self, request, view):
        if getattr(settings, "ENVIRONMENT", "development") == "test":
            return None
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


def generate_otp_code(length: int = 6) -> str:
    return "".join(str(secrets.randbelow(10)) for _ in range(length))


def hash_otp(otp: str, salt: Optional[str] = None) -> tuple[str, str]:
    if salt is None:
        salt = secrets.token_hex(16)
    key = f"{salt}:{settings.SECRET_KEY}".encode("utf-8")
    digest = hashlib.pbkdf2_hmac("sha256", otp.encode("utf-8"), key, 100_000).hex()
    return digest, salt


def verify_otp_hash(otp: str, stored_hash: str, salt: str) -> bool:
    computed, _ = hash_otp(otp, salt=salt)
    return hmac.compare_digest(computed, stored_hash)


def issue_otp_for_user(user: User, purpose: str) -> str:
    now = timezone.now()
    EmailVerification.objects.filter(
        user=user,
        purpose=purpose,
        consumed_at__isnull=True,
    ).update(consumed_at=now)

    otp = generate_otp_code(6)
    otp_hash, otp_salt = hash_otp(otp)
    EmailVerification.objects.create(
        user=user,
        purpose=purpose,
        otp_hash=otp_hash,
        otp_salt=otp_salt,
        attempts=0,
        max_attempts=5,
        expires_at=now + timedelta(minutes=settings.OTP_EXPIRY_MINUTES),
        last_sent_at=now,
    )
    return otp


def _build_otp_html(full_name: str, otp: str, purpose: str, expiry_minutes: int) -> tuple[str, str]:
    if purpose == EmailVerification.PURPOSE_PASSWORD_RESET:
        subject = f"Reset your OrderLens AI password ({otp})"
        heading = "Password Reset Verification"
        intro = "We received a request to reset the password for your OrderLens AI account."
        note = "If you did not request a password reset, you can safely ignore this email."
    else:
        subject = f"Verify your OrderLens AI email ({otp})"
        heading = "Verify Your Email Address"
        intro = "Welcome to OrderLens AI! Enter the 6-digit verification code below to activate your account."
        note = "You must verify your email before scanning or confirming handwritten orders."

    html = f"""
    <!DOCTYPE html>
    <html>
    <body style="font-family: 'Segoe UI', Arial, sans-serif; background-color: #f6f8f7; margin: 0; padding: 32px 16px;">
      <div style="max-width: 520px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden;">
        <div style="background: #064e3b; padding: 24px 28px; color: #ffffff;">
          <div style="font-size: 20px; font-weight: 700;">OrderLens AI</div>
          <div style="font-size: 13px; color: #a7f3d0; margin-top: 4px;">Intelligent Handwritten Order Processing</div>
        </div>
        <div style="padding: 28px;">
          <h2 style="margin: 0 0 12px; font-size: 20px; color: #0f172a;">{heading}</h2>
          <p style="margin: 0 0 16px; color: #475569; font-size: 15px; line-height: 1.6;">
            Hi {full_name},<br/><br/>{intro}
          </p>
          <div style="background: #ecfdf5; border: 1px dashed #059669; border-radius: 10px; padding: 18px; text-align: center; margin: 22px 0;">
            <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #065f46; font-weight: 600;">One-Time Verification Code</div>
            <div style="font-size: 34px; font-weight: 800; letter-spacing: 0.25em; color: #064e3b; margin-top: 6px;">{otp}</div>
          </div>
          <p style="margin: 0 0 12px; color: #64748b; font-size: 13px;">
            This code expires in <strong>{expiry_minutes} minutes</strong>. Never share it with anyone.
          </p>
          <p style="margin: 0; color: #94a3b8; font-size: 12px;">{note}</p>
        </div>
      </div>
    </body>
    </html>
    """
    return subject, html


def send_otp_email(to_email: str, full_name: str, otp: str, purpose: str = EmailVerification.PURPOSE_EMAIL) -> dict:
    subject, html_body = _build_otp_html(full_name, otp, purpose, settings.OTP_EXPIRY_MINUTES)

    smtp_configured = bool(
        settings.EMAIL_HOST
        and settings.EMAIL_HOST_USER
        and settings.EMAIL_HOST_PASSWORD
        and "your_brevo" not in settings.EMAIL_HOST_USER
        and "your_brevo" not in settings.EMAIL_HOST_PASSWORD
    )

    if not smtp_configured:
        if settings.SMTP_CONSOLE_FALLBACK and settings.ENVIRONMENT in ("development", "test"):
            logger.warning(
                "[DEV EMAIL FALLBACK] To=%s | Purpose=%s | OTP=%s (expires in %sm)",
                to_email,
                purpose,
                otp,
                settings.OTP_EXPIRY_MINUTES,
            )
            return {"mode": "console_fallback", "provider": settings.SMTP_PROVIDER}
        raise EmailDeliveryError("SMTP email provider is not configured.")

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.DEFAULT_FROM_EMAIL}>"
    msg["To"] = to_email
    plain_text = (
        f"Hi {full_name},\n\nYour OrderLens AI verification code is: {otp}\n"
        f"It expires in {settings.OTP_EXPIRY_MINUTES} minutes.\n"
    )
    msg.attach(MIMEText(plain_text, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        with smtplib.SMTP(settings.EMAIL_HOST, settings.EMAIL_PORT, timeout=15) as server:
            if settings.EMAIL_USE_TLS:
                server.starttls()
            server.login(settings.EMAIL_HOST_USER, settings.EMAIL_HOST_PASSWORD)
            server.sendmail(settings.DEFAULT_FROM_EMAIL, [to_email], msg.as_string())
        return {"mode": "smtp", "provider": settings.SMTP_PROVIDER}
    except Exception as exc:
        logger.exception("SMTP email send failed for %s", to_email)
        raise EmailDeliveryError(f"Failed to send email via SMTP: {exc}") from exc
