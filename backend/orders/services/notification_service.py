from typing import Any, Optional

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

from orders.models import Notification


def emit_user_notification(
    user_id: int,
    event_type: str,
    title: str,
    message: str,
    payload: Optional[dict[str, Any]] = None,
    persist: bool = True,
) -> Optional[Notification]:
    notif: Optional[Notification] = None
    if persist:
        notif = Notification.objects.create(
            user_id=user_id,
            event_type=event_type,
            title=title,
            message=message,
            payload_json=payload,
            is_read=False,
        )

    channel_layer = get_channel_layer()
    if channel_layer is not None:
        ws_payload = {
            "id": notif.id if notif else None,
            "event_type": event_type,
            "title": title,
            "message": message,
            "payload": payload or {},
            "created_at": notif.created_at.isoformat() if notif else None,
        }
        async_to_sync(channel_layer.group_send)(
            f"user_{user_id}",
            {
                "type": "notification.message",
                "event": event_type,
                "data": ws_payload,
            },
        )
    return notif
