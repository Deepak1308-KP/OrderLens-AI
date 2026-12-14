from rest_framework.permissions import BasePermission


class IsVerifiedUser(BasePermission):
    message = "Email verification is required to access order processing features."

    def has_permission(self, request, view) -> bool:
        user = request.user
        return bool(user and user.is_authenticated and user.is_active and user.is_verified)
