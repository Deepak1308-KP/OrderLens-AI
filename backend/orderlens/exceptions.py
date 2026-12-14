from rest_framework import status
from rest_framework.views import exception_handler


def custom_exception_handler(exc, context):
    """Ensure consistent `{detail: ...}` error shapes for frontend compatibility."""
    response = exception_handler(exc, context)
    if response is not None:
        if isinstance(response.data, dict) and "detail" not in response.data:
            # Flatten validation field errors into a readable detail string/list
            messages = []
            for field, err_val in response.data.items():
                if isinstance(err_val, list):
                    messages.append(f"{field}: {err_val[0]}")
                else:
                    messages.append(f"{field}: {err_val}")
            response.data = {
                "detail": " • ".join(messages) if messages else "Request validation failed.",
                "errors": response.data,
            }
        elif isinstance(response.data, list):
            response.data = {"detail": " • ".join(str(x) for x in response.data)}
    return response
