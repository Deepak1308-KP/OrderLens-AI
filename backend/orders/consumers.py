from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import AccessToken

from accounts.models import User


@database_sync_to_async
def _get_verified_user_from_token(token_str: str) -> User | None:
    try:
        token = AccessToken(token_str)
        user_id = int(token.get("user_id") or token["sub"])
        user = User.objects.filter(id=user_id, is_active=True, is_verified=True).first()
        return user
    except (TokenError, KeyError, ValueError, TypeError):
        return None


class NotificationsConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        query_string = self.scope.get("query_string", b"").decode("utf-8")
        params = parse_qs(query_string)
        token_list = params.get("token", [])
        if not token_list:
            await self.close(code=4001)
            return

        user = await _get_verified_user_from_token(token_list[0])
        if user is None:
            await self.close(code=4003)
            return

        self.user_id = user.id
        self.group_name = f"user_{user.id}"

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await self.send_json({
            "event": "connected",
            "data": {"user_id": user.id, "message": "Real-time notifications active."},
        })

    async def disconnect(self, close_code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        if text_data and text_data.strip().lower() == "ping":
            await self.send_json({"event": "pong", "data": {}})

    async def notification_message(self, event):
        await self.send_json({
            "event": event.get("event", "notification"),
            "data": event.get("data", {}),
        })
