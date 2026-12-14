from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import AccessToken

from accounts.models import EmailVerification, User
from accounts.serializers import (
    ForgotPasswordSerializer,
    LoginSerializer,
    RegisterSerializer,
    ResendOTPSerializer,
    ResetPasswordSerializer,
    UserSerializer,
    UserUpdateSerializer,
    VerifyEmailSerializer,
)
from accounts.services import (
    AuthLoginThrottle,
    EmailDeliveryError,
    OTPThrottle,
    issue_otp_for_user,
    send_otp_email,
    verify_otp_hash,
)


def _issue_token_payload(user: User) -> dict:
    token = AccessToken.for_user(user)
    token["email"] = user.email
    token["role"] = user.role
    token["type"] = "access"
    return {
        "access_token": str(token),
        "token_type": "bearer",
        "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "user": UserSerializer(user).data,
    }


def _validate_otp(user: User, otp: str, purpose: str) -> tuple[EmailVerification | None, Response | None]:
    now = timezone.now()
    record = (
        EmailVerification.objects.filter(user=user, purpose=purpose, consumed_at__isnull=True)
        .order_by("-id")
        .first()
    )
    if record is None:
        return None, Response(
            {"detail": "No active verification code found. Please request a new code."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if record.expires_at < now:
        record.consumed_at = now
        record.save(update_fields=["consumed_at"])
        return None, Response(
            {"detail": "Verification code has expired. Please request a new code."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    if record.attempts >= record.max_attempts:
        record.consumed_at = now
        record.save(update_fields=["consumed_at"])
        return None, Response(
            {"detail": "Maximum OTP attempts exceeded. Please request a new code."},
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    if not verify_otp_hash(otp, record.otp_hash, record.otp_salt):
        record.attempts += 1
        record.save(update_fields=["attempts"])
        remaining = max(0, record.max_attempts - record.attempts)
        return None, Response(
            {"detail": f"Invalid verification code. {remaining} attempt(s) remaining."},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return record, None


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [OTPThrottle]

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        email = data["email"].lower().strip()
        shop_name = (data.get("shop_name") or "").strip() or None
        phone = (data.get("phone") or "").strip() or None

        existing = User.objects.filter(email=email).first()
        if existing:
            if existing.is_verified:
                return Response(
                    {"detail": "An account with this email already exists."},
                    status=status.HTTP_409_CONFLICT,
                )
            existing.full_name = data["full_name"].strip()
            existing.shop_name = shop_name
            existing.phone = phone
            existing.set_password(data["password"])
            existing.save()
            user = existing
        else:
            user = User.objects.create_user(
                email=email,
                full_name=data["full_name"].strip(),
                password=data["password"],
                shop_name=shop_name,
                phone=phone,
                is_verified=False,
                is_active=True,
            )

        otp = issue_otp_for_user(user, EmailVerification.PURPOSE_EMAIL)
        try:
            send_otp_email(user.email, user.full_name, otp, purpose=EmailVerification.PURPOSE_EMAIL)
        except EmailDeliveryError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        return Response(
            {
                "message": "Registration successful. Please verify your email with the 6-digit OTP sent to your inbox.",
                "email": user.email,
                "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyEmailView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthLoginThrottle]

    def post(self, request):
        serializer = VerifyEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].lower().strip()
        otp = serializer.validated_data["otp"]

        user = User.objects.filter(email=email).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)

        if user.is_verified:
            return Response(_issue_token_payload(user), status=status.HTTP_200_OK)

        record, err_resp = _validate_otp(user, otp, EmailVerification.PURPOSE_EMAIL)
        if err_resp is not None:
            return err_resp

        now = timezone.now()
        record.consumed_at = now
        record.save(update_fields=["consumed_at"])
        user.is_verified = True
        user.verified_at = now
        user.last_login_at = now
        user.save(update_fields=["is_verified", "verified_at", "last_login_at"])

        return Response(_issue_token_payload(user), status=status.HTTP_200_OK)


class ResendOTPView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [OTPThrottle]

    def post(self, request):
        serializer = ResendOTPSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].lower().strip()
        purpose = serializer.validated_data["purpose"]

        user = User.objects.filter(email=email).first()
        if not user:
            return Response({"detail": "Account not found."}, status=status.HTTP_404_NOT_FOUND)

        if purpose == EmailVerification.PURPOSE_EMAIL and user.is_verified:
            return Response({"detail": "Email is already verified."}, status=status.HTTP_400_BAD_REQUEST)

        latest = EmailVerification.objects.filter(user=user, purpose=purpose).order_by("-id").first()
        now = timezone.now()
        if latest:
            elapsed = (now - latest.last_sent_at).total_seconds()
            if elapsed < settings.OTP_RESEND_COOLDOWN_SECONDS:
                wait_sec = int(settings.OTP_RESEND_COOLDOWN_SECONDS - elapsed) + 1
                return Response(
                    {"detail": f"Please wait {wait_sec} seconds before requesting another OTP."},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        otp = issue_otp_for_user(user, purpose)
        try:
            send_otp_email(user.email, user.full_name, otp, purpose=purpose)
        except EmailDeliveryError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        return Response(
            {
                "message": "A new 6-digit verification code has been sent to your email.",
                "email": user.email,
                "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            },
            status=status.HTTP_200_OK,
        )


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthLoginThrottle]

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].lower().strip()
        password = serializer.validated_data["password"]

        user = User.objects.filter(email=email).first()
        if not user or not user.check_password(password):
            return Response({"detail": "Invalid email or password."}, status=status.HTTP_401_UNAUTHORIZED)

        if not user.is_active:
            return Response({"detail": "Account is deactivated."}, status=status.HTTP_403_FORBIDDEN)

        if not user.is_verified:
            return Response(
                {
                    "detail": "EMAIL_NOT_VERIFIED: Please verify your email address with the 6-digit OTP before accessing OrderLens AI."
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        user.last_login_at = timezone.now()
        user.save(update_fields=["last_login_at"])
        return Response(_issue_token_payload(user), status=status.HTTP_200_OK)


class ForgotPasswordView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [OTPThrottle]

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].lower().strip()
        user = User.objects.filter(email=email).first()

        if user and user.is_active:
            otp = issue_otp_for_user(user, EmailVerification.PURPOSE_PASSWORD_RESET)
            try:
                send_otp_email(user.email, user.full_name, otp, purpose=EmailVerification.PURPOSE_PASSWORD_RESET)
            except EmailDeliveryError as exc:
                return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)

        return Response(
            {
                "message": "If an account exists for this email, a 6-digit password reset code has been sent.",
                "email": email,
                "cooldown_seconds": settings.OTP_RESEND_COOLDOWN_SECONDS,
            },
            status=status.HTTP_200_OK,
        )


class ResetPasswordView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [AuthLoginThrottle]

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"].lower().strip()
        otp = serializer.validated_data["otp"]
        new_password = serializer.validated_data["new_password"]

        user = User.objects.filter(email=email).first()
        if not user:
            return Response({"detail": "Invalid email or verification code."}, status=status.HTTP_400_BAD_REQUEST)

        record, err_resp = _validate_otp(user, otp, EmailVerification.PURPOSE_PASSWORD_RESET)
        if err_resp is not None:
            return err_resp

        now = timezone.now()
        record.consumed_at = now
        record.save(update_fields=["consumed_at"])
        user.set_password(new_password)
        if not user.is_verified:
            user.is_verified = True
            user.verified_at = now
        user.save()

        return Response(
            {"message": "Your password has been reset successfully. You can now sign in.", "email": user.email},
            status=status.HTTP_200_OK,
        )


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def put(self, request):
        serializer = UserUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        user = request.user
        if "full_name" in data:
            user.full_name = data["full_name"].strip()
        if "shop_name" in data:
            user.shop_name = (data["shop_name"] or "").strip() or None
        if "phone" in data:
            user.phone = (data["phone"] or "").strip() or None
        user.save()
        return Response(UserSerializer(user).data)
