import pytest
from channels.testing import WebsocketCommunicator
from pydantic import ValidationError

from orderlens.asgi import application
from orders.services.matching_service import match_extracted_order
from orders.services.schemas import ExtractedOrderLine, GeminiExtractionOutput
from tests.conftest import register_and_verify_user

pytestmark = pytest.mark.django_db


def test_ai_extraction_schema_validation():
    valid = GeminiExtractionOutput.model_validate(
        {
            "raw_text": "Parle G 2 box\nColgt paste 100g 1",
            "items": [
                {
                    "original_text": "Parle G 2 box",
                    "product_name": "Parle-G",
                    "quantity": 2,
                    "unit": "box",
                    "size": None,
                    "confidence": 0.92,
                }
            ],
        }
    )
    assert len(valid.items) == 1
    assert valid.items[0].size is None

    with pytest.raises(ValidationError):
        ExtractedOrderLine(original_text="Salt", product_name="Tata Salt", quantity=-2, confidence=0.8)


def test_intelligent_matching_edge_cases(seeded_catalogue):
    extraction = GeminiExtractionOutput(
        raw_text="sample lines",
        items=[
            ExtractedOrderLine(
                original_text="Colgt paste 100g x 2",
                product_name="Colgt paste",
                quantity=2,
                unit="tube",
                size="100g",
                confidence=0.91,
            ),
            ExtractedOrderLine(
                original_text="Britania Goodday 150g 4 pkt",
                product_name="Britania Goodday",
                quantity=4,
                unit="pkt",
                size="150g",
                confidence=0.89,
            ),
            ExtractedOrderLine(
                original_text="Parle G 2 box",
                product_name="Parle-G",
                quantity=2,
                unit="box",
                size=None,
                confidence=0.92,
            ),
            ExtractedOrderLine(
                original_text="Dove soap 100g",
                product_name="Dove soap",
                quantity=None,
                unit="bar",
                size="100g",
                confidence=0.88,
            ),
            ExtractedOrderLine(
                original_text="Organic Quinoa Imported 500g 1",
                product_name="Organic Quinoa Imported",
                quantity=1,
                unit="pack",
                size="500g",
                confidence=0.90,
            ),
            ExtractedOrderLine(
                original_text="?? scribbled ?? 4",
                product_name=None,
                quantity=4,
                unit=None,
                size=None,
                confidence=0.22,
                is_unreadable=True,
            ),
        ],
    )

    matched, summary = match_extracted_order(extraction)
    assert len(matched) == 6
    assert summary.total_lines == 6

    assert matched[0].match_status == "matched"
    assert "Colgate" in matched[0].matched_product_name
    assert matched[0].matched_size == "100g"
    assert matched[0].line_total == 124.0

    assert matched[1].match_status == "matched"
    assert "Good Day" in matched[1].matched_product_name
    assert matched[1].matched_size == "150g"

    assert matched[2].match_status == "missing_information"
    assert matched[2].is_resolved is False
    assert matched[2].matched_variant_id is None
    assert len(matched[2].available_variants) >= 3

    assert matched[3].match_status == "missing_information"
    assert matched[3].is_resolved is False
    assert matched[3].quantity is None

    assert matched[4].match_status == "product_not_found"
    assert matched[4].is_resolved is False

    assert matched[5].match_status == "unreadable"
    assert matched[5].is_resolved is False


def test_ai_process_sample_order_and_order_confirmation_lifecycle(api_client, seeded_catalogue, captured_otps, monkeypatch):
    token, _ = register_and_verify_user(api_client, captured_otps, "orders@example.com")
    api_client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    import orders.views as orders_views

    def fake_extract(image):
        return (
            GeminiExtractionOutput(
                raw_text="1. Parle-G 100g - 4 pkt\n2. Tata Salt 1kg - 2",
                items=[
                    ExtractedOrderLine(
                        original_text="1. Parle-G 100g - 4 pkt",
                        product_name="Parle-G",
                        quantity=4,
                        unit="pkt",
                        size="100g",
                        confidence=0.95,
                    ),
                    ExtractedOrderLine(
                        original_text="2. Tata Salt 1kg - 2",
                        product_name="Tata Salt",
                        quantity=2,
                        unit="pack",
                        size="1kg",
                        confidence=0.94,
                    ),
                ],
            ),
            "gemini-2.5-flash",
        )

    monkeypatch.setattr(orders_views, "extract_order_with_gemini", fake_extract)

    proc_res = api_client.post(
        "/api/ai/process-order",
        {"sample_id": "sample-01-neat-kirana", "rotation_degrees": "0", "enhance_readability": "true"},
        format="multipart",
    )
    assert proc_res.status_code == 200, proc_res.data
    job = proc_res.data
    assert job["status"] == "completed"
    assert job["summary"]["matched_lines"] == 2

    # Unresolved line must block immediate confirmation
    unresolved_order = api_client.post(
        "/api/orders",
        {
            "document_id": job["document_id"],
            "ai_result_id": job["job_id"],
            "confirm_immediately": True,
            "items": [
                {
                    "line_number": 1,
                    "original_text": "Parle G 2 box",
                    "product_name_snapshot": "Parle-G Original Gluco Biscuits",
                    "quantity": 2,
                    "unit_price": 10.0,
                    "match_status": "missing_information",
                    "is_resolved": False,
                }
            ],
        },
        format="json",
    )
    assert unresolved_order.status_code == 422

    # Confirm valid resolved order & check server-side calculations
    items_payload = [
        {
            "line_number": item["line_number"],
            "original_text": item["original_text"],
            "product_id": item["matched_product_id"],
            "variant_id": item["matched_variant_id"],
            "product_name_snapshot": item["matched_product_name"],
            "size_snapshot": item["matched_size"],
            "sku_snapshot": item["sku"],
            "quantity": item["quantity"],
            "unit": item["unit"],
            "unit_price": item["unit_price"],
            "confidence": item["confidence"],
            "match_status": item["match_status"],
            "is_resolved": True,
        }
        for item in job["items"]
    ]

    confirmed = api_client.post(
        "/api/orders",
        {
            "document_id": job["document_id"],
            "ai_result_id": job["job_id"],
            "customer_name": "Ramesh Gupta",
            "discount_amount": 6.0,
            "confirm_immediately": True,
            "items": items_payload,
        },
        format="json",
    )
    assert confirmed.status_code == 201, confirmed.data
    order = confirmed.data
    assert float(order["subtotal"]) == 96.0
    assert float(order["total_amount"]) == 90.0
    assert order["is_confirmed"] is True
    assert len(order["activity_logs"]) >= 1

    packed = api_client.patch(
        f"/api/orders/{order['id']}/status",
        {"status": "packed"},
        format="json",
    )
    assert packed.status_code == 200
    assert packed.data["status"] == "packed"

    stats = api_client.get("/api/dashboard/stats")
    assert stats.status_code == 200
    assert stats.data["total_orders"] >= 1
    assert stats.data["total_revenue"] >= 90.0


@pytest.mark.django_db(transaction=True)
@pytest.mark.asyncio
async def test_channels_websocket_auth_and_ping_pong(api_client, captured_otps):
    from asgiref.sync import sync_to_async

    token, _ = await sync_to_async(register_and_verify_user)(api_client, captured_otps, "wsuser@example.com")

    # Invalid token rejected
    bad_comm = WebsocketCommunicator(application, "/ws/notifications?token=invalidtoken")
    connected, _ = await bad_comm.connect()
    assert connected is False

    # Valid verified user connects, receives welcome, and gets pong for ping
    comm = WebsocketCommunicator(application, f"/ws/notifications?token={token}")
    connected, _ = await comm.connect()
    assert connected is True

    welcome = await comm.receive_json_from()
    assert welcome["event"] == "connected"

    await comm.send_to(text_data="ping")
    pong = await comm.receive_json_from()
    assert pong["event"] == "pong"

    await comm.disconnect()
