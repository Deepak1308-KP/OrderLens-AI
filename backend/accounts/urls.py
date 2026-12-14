from django.urls import re_path
from accounts import views

urlpatterns = [
    re_path(r"^register/?$", views.RegisterView.as_view(), name="auth-register"),
    re_path(r"^verify-email/?$", views.VerifyEmailView.as_view(), name="auth-verify-email"),
    re_path(r"^resend-otp/?$", views.ResendOTPView.as_view(), name="auth-resend-otp"),
    re_path(r"^login/?$", views.LoginView.as_view(), name="auth-login"),
    re_path(r"^forgot-password/?$", views.ForgotPasswordView.as_view(), name="auth-forgot-password"),
    re_path(r"^reset-password/?$", views.ResetPasswordView.as_view(), name="auth-reset-password"),
    re_path(r"^me/?$", views.MeView.as_view(), name="auth-me"),
]
