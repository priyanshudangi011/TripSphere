import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from search.app import app
from search.dataset import DESTINATIONS, PROPERTIES
from search.ranking import normalise_weights, rank
from search.upstream import UpstreamError, get_json

client = TestClient(app)
AUTH = {"X-Service-Token": "dev-service-token"}


def test_dataset_shape():
    assert len(DESTINATIONS) == 12
    assert len(PROPERTIES) == 40
    assert [p.id for p in PROPERTIES] == [f"prop-{i:02d}" for i in range(1, 41)]
    dest_ids = {d["id"] for d in DESTINATIONS}
    assert all(p.destination_id in dest_ids for p in PROPERTIES)
    assert all(isinstance(p.price_per_night_inr, int) for p in PROPERTIES)


def test_health_ready_public():
    for path in ("/health", "/ready"):
        r = client.get(path)
        assert r.status_code == 200 and r.json()["success"] is True
    assert client.get("/ready").json()["data"]["properties"] == 40


def test_auth_rejection_and_acceptance():
    assert client.get("/destinations").status_code == 401
    r = client.get("/destinations", headers={"X-Service-Token": "wrong"})
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"
    r = client.get("/destinations", headers=AUTH)
    assert r.status_code == 200 and r.json()["meta"]["total"] == 12


def test_destination_search():
    r = client.get("/destinations", params={"q": "goa"}, headers=AUTH)
    rows = r.json()["data"]
    assert len(rows) == 1 and rows[0]["id"] == "dest-goa"
    assert rows[0]["propertyCount"] == 4


def test_search_filters_and_reasons():
    r = client.get("/search", params={"destination": "dest-goa", "guests": 2},
                   headers=AUTH)
    assert r.status_code == 200
    rows = r.json()["data"]
    assert rows and all(x["destinationId"] == "dest-goa" for x in rows)
    assert all(x["availableRooms"] > 0 for x in rows)  # sold-out excluded
    assert all(x["reasons"] for x in rows)
    scores = [x["score"] for x in rows]
    assert scores == sorted(scores, reverse=True)


def test_budget_filter_and_recommendations():
    r = client.get("/search", params={"maxPrice": 2000}, headers=AUTH)
    assert all(x["pricePerNightInr"] <= 2000 for x in r.json()["data"])
    r = client.get("/recommendations/budget",
                   params={"budgetPerNight": 3000, "nights": 3, "guests": 2},
                   headers=AUTH)
    rows = r.json()["data"]
    assert rows
    assert all(x["pricePerNightInr"] <= 3000 for x in rows)
    assert all(x["estimatedTotalInr"] == x["pricePerNightInr"] * 3 for x in rows)


def test_amenity_matching():
    r = client.get("/search", params={"amenities": "pool,spa"}, headers=AUTH)
    rows = r.json()["data"]
    assert rows
    assert all({"pool", "spa"}.issubset(set(x["amenities"])) for x in rows)
    assert any("Matches 2/2 requested amenities" in reason
               for x in rows for reason in x["reasons"])


def test_ranking_order_price_weight_dominates():
    goa = [p for p in PROPERTIES if p.destination_id == "dest-goa"
           and p.available_rooms > 0]
    ranked = rank(goa, weights={"price": 1, "rating": 0, "popularity": 0,
                                "amenities": 0, "availability": 0})
    prices = [r.property.price_per_night_inr for r in ranked]
    assert prices == sorted(prices)
    assert "Lowest price" in ranked[0].reasons[0]


def test_ranking_weights_validation():
    with pytest.raises(ValueError):
        normalise_weights({"bogus": 1})
    with pytest.raises(ValueError):
        normalise_weights({"price": -1})
    w = normalise_weights({"price": 2, "rating": 2, "popularity": 0,
                           "amenities": 0, "availability": 0})
    assert w["price"] == pytest.approx(0.5)


def test_rank_payload_properties():
    payload = {"properties": [
        {"id": "x1", "name": "Cheap Low Rated", "destinationId": "dest-goa",
         "pricePerNightInr": 1000, "rating": 3.0, "reviewCount": 500,
         "availableRooms": 5, "totalRooms": 10, "amenities": ["wifi"]},
        {"id": "x2", "name": "Pricey Top Rated", "destinationId": "dest-goa",
         "pricePerNightInr": 9000, "rating": 5.0, "reviewCount": 500,
         "availableRooms": 5, "totalRooms": 10, "amenities": ["wifi", "pool"]},
    ], "weights": {"price": 0, "rating": 1, "popularity": 0,
                   "amenities": 0, "availability": 0}}
    r = client.post("/rank", json=payload, headers=AUTH)
    rows = r.json()["data"]
    assert [x["id"] for x in rows] == ["x2", "x1"]
    assert all(x["reasons"] for x in rows)


def test_availability_aggregation_read_only():
    before = [(p.id, p.available_rooms) for p in PROPERTIES]
    r = client.post("/availability", headers=AUTH, json={
        "checkIn": "2026-12-24", "checkOut": "2026-12-27",
        "destination": "dest-goa", "guests": 2})
    data = r.json()["data"]
    assert data["nights"] == 3 and data["readOnly"] is True
    assert data["propertiesConsidered"] == 4
    assert data["availableProperties"] + data["soldOutProperties"] == 4
    assert [(p.id, p.available_rooms) for p in PROPERTIES] == before
    bad = client.post("/availability", headers=AUTH, json={
        "checkIn": "2026-12-27", "checkOut": "2026-12-27"})
    assert bad.status_code == 400


def test_analytics():
    r = client.get("/analytics/occupancy", headers=AUTH)
    data = r.json()["data"]
    assert data["properties"] == 40
    assert data["totalRooms"] == sum(p.total_rooms for p in PROPERTIES)
    assert 0 < data["overallOccupancyRate"] < 1
    assert len(data["byDestination"]) == 12

    r = client.get("/analytics/destinations/popularity", headers=AUTH)
    rows = r.json()["data"]["destinations"]
    assert len(rows) == 12
    assert [x["rank"] for x in rows] == list(range(1, 13))
    scores = [x["popularityScore"] for x in rows]
    assert scores == sorted(scores, reverse=True)


def test_sort_options():
    r = client.get("/search", params={"sort": "price_asc", "limit": 5},
                   headers=AUTH)
    prices = [x["pricePerNightInr"] for x in r.json()["data"]]
    assert prices == sorted(prices)
    r = client.get("/search", params={"sort": "bogus"}, headers=AUTH)
    assert r.status_code == 400


def test_upstream_retry_bounded_and_recovers():
    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] < 3:
            return httpx.Response(503, json={"error": "busy"})
        return httpx.Response(200, json={"ok": True})

    out = asyncio.run(get_json(
        "http://upstream.test/health", max_retries=2, backoff_seconds=0.01,
        transport=httpx.MockTransport(handler)))
    assert out == {"ok": True} and calls["n"] == 3


def test_upstream_no_retry_on_4xx_and_gives_up():
    calls = {"n": 0}

    def handler_404(request):
        calls["n"] += 1
        return httpx.Response(404, json={})

    with pytest.raises(UpstreamError):
        asyncio.run(get_json("http://upstream.test/x", max_retries=3,
                             backoff_seconds=0.01,
                             transport=httpx.MockTransport(handler_404)))
    assert calls["n"] == 1

    calls["n"] = 0

    def handler_503(request):
        calls["n"] += 1
        return httpx.Response(503, json={})

    with pytest.raises(UpstreamError):
        asyncio.run(get_json("http://upstream.test/x", max_retries=2,
                             backoff_seconds=0.01,
                             transport=httpx.MockTransport(handler_503)))
    assert calls["n"] == 3  # 1 initial + 2 bounded retries
