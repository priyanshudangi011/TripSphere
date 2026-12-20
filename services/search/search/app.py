"""TripSphere search/recommendation service (port 5402).

READ-ONLY by design: it searches/ranks/aggregates a property read model
(embedded synthetic dataset or payload-provided properties) and NEVER
mutates booking inventory — holds/reservations live in the booking API.

Auth: every route except GET /health and GET /ready requires header
``X-Service-Token`` equal to env ``SERVICE_TOKEN``
(default ``dev-service-token`` for local dev only — override in real envs).
"""
from __future__ import annotations

import hmac
import json
import logging
import os
import time
import uuid
from datetime import date
from typing import Any

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from .analytics import destination_popularity, occupancy_analytics
from .dataset import DESTINATIONS, PROPERTIES, Property
from .ranking import DEFAULT_WEIGHTS, rank

SERVICE_TOKEN = os.environ.get("SERVICE_TOKEN", "dev-service-token")
PUBLIC_PATHS = {"/health", "/ready"}


class JsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {"level": record.levelname, "logger": record.name,
                   "message": record.getMessage()}
        for key in ("requestId", "method", "path", "status", "durationMs"):
            if hasattr(record, key):
                payload[key] = getattr(record, key)
        return json.dumps(payload)


_handler = logging.StreamHandler()
_handler.setFormatter(JsonFormatter())
logger = logging.getLogger("search")
logger.handlers = [_handler]
logger.setLevel(logging.INFO)
logger.propagate = False

app = FastAPI(title="TripSphere Search Service", version="v1")


def _envelope(data: Any, request_id: str, meta: dict | None = None) -> dict:
    return {"success": True, "data": data,
            "meta": {"requestId": request_id, **(meta or {})}}


def _error(code: str, message: str, request_id: str, status: int) -> JSONResponse:
    return JSONResponse(status_code=status, content={
        "success": False, "error": {"code": code, "message": message},
        "meta": {"requestId": request_id}})


@app.middleware("http")
async def auth_and_logging(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    request.state.request_id = request_id
    start = time.perf_counter()
    if request.url.path not in PUBLIC_PATHS:
        token = request.headers.get("x-service-token", "")
        if not hmac.compare_digest(token, SERVICE_TOKEN):
            response = _error("UNAUTHORIZED",
                              "missing or invalid X-Service-Token",
                              request_id, 401)
            response.headers["x-request-id"] = request_id
            logger.info("auth rejected", extra={
                "requestId": request_id, "method": request.method,
                "path": request.url.path, "status": 401,
                "durationMs": round((time.perf_counter() - start) * 1000, 2)})
            return response
    response = await call_next(request)
    response.headers["x-request-id"] = request_id
    logger.info("request", extra={
        "requestId": request_id, "method": request.method,
        "path": request.url.path, "status": response.status_code,
        "durationMs": round((time.perf_counter() - start) * 1000, 2)})
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    rid = getattr(request.state, "request_id", str(uuid.uuid4()))
    first = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(p) for p in first.get("loc", []) if p != "body")
    msg = f"{loc}: {first.get('msg', 'invalid input')}" if loc else "invalid input"
    return _error("VALIDATION_ERROR", msg, rid, 422)


@app.exception_handler(ValueError)
async def value_error_handler(request: Request, exc: ValueError):
    rid = getattr(request.state, "request_id", str(uuid.uuid4()))
    return _error("SEARCH_ERROR", str(exc), rid, 400)


# --------------------------------------------------------------------------
# Payload models
# --------------------------------------------------------------------------

class PropertyIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    id: str
    name: str
    destination_id: str = Field(alias="destinationId")
    destination_name: str = Field(default="", alias="destinationName")
    type: str = "hotel"
    stars: int = Field(default=3, ge=1, le=5)
    rating: float = Field(default=0.0, ge=0, le=5)
    review_count: int = Field(default=0, alias="reviewCount", ge=0)
    price_per_night_inr: int = Field(alias="pricePerNightInr", ge=0)
    amenities: list[str] = []
    max_guests: int = Field(default=2, alias="maxGuests", ge=1)
    total_rooms: int = Field(default=1, alias="totalRooms", ge=0)
    available_rooms: int = Field(default=0, alias="availableRooms", ge=0)
    popularity: int = Field(default=50, ge=0, le=100)
    cancellation_policy: str = Field(default="moderate",
                                     alias="cancellationPolicy")

    def to_property(self) -> Property:
        return Property(
            id=self.id, name=self.name, destination_id=self.destination_id,
            destination_name=self.destination_name or self.destination_id,
            type=self.type, stars=self.stars, rating=self.rating,
            review_count=self.review_count,
            price_per_night_inr=self.price_per_night_inr,
            amenities=tuple(self.amenities), max_guests=self.max_guests,
            total_rooms=self.total_rooms, available_rooms=self.available_rooms,
            popularity=self.popularity,
            cancellation_policy=self.cancellation_policy)


class SearchIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    destination: str | None = None
    guests: int = Field(default=1, ge=1, le=50)
    min_price: int | None = Field(default=None, alias="minPrice", ge=0)
    max_price: int | None = Field(default=None, alias="maxPrice", ge=0)
    amenities: list[str] = []
    type: str | None = None
    stars: int | None = Field(default=None, ge=1, le=5)
    min_rating: float | None = Field(default=None, alias="minRating", ge=0, le=5)
    cancellation: str | None = None
    only_available: bool = Field(default=True, alias="onlyAvailable")
    sort: str = "relevance"
    weights: dict[str, float] | None = None
    limit: int = Field(default=20, ge=1, le=100)
    properties: list[PropertyIn] | None = None


class AvailabilityIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    check_in: date = Field(alias="checkIn")
    check_out: date = Field(alias="checkOut")
    destination: str | None = None
    guests: int = Field(default=1, ge=1, le=50)
    properties: list[PropertyIn] | None = None


# --------------------------------------------------------------------------
# Core filtering
# --------------------------------------------------------------------------

def _source(payload_props: list[PropertyIn] | None) -> list[Property]:
    if payload_props is not None:
        return [p.to_property() for p in payload_props]
    return list(PROPERTIES)


def _filter(props: list[Property], *, destination=None, guests=1,
            min_price=None, max_price=None, amenities=(), type_=None,
            stars=None, min_rating=None, cancellation=None,
            only_available=True) -> list[Property]:
    out = []
    for p in props:
        if destination and destination.lower() not in (
                p.destination_id.lower(), p.destination_name.lower()) \
                and destination.lower() not in p.destination_name.lower():
            continue
        if p.max_guests < guests:
            continue
        if min_price is not None and p.price_per_night_inr < min_price:
            continue
        if max_price is not None and p.price_per_night_inr > max_price:
            continue
        if amenities and not set(amenities).issubset(set(p.amenities)):
            continue
        if type_ and p.type != type_:
            continue
        if stars is not None and p.stars < stars:
            continue
        if min_rating is not None and p.rating < min_rating:
            continue
        if cancellation and p.cancellation_policy != cancellation:
            continue
        if only_available and p.available_rooms <= 0:
            continue
        out.append(p)
    return out


def _search_result(props, *, sort, weights, amenities, limit, request_id):
    ranked = rank(props, weights=weights,
                  requested_amenities=tuple(amenities))
    if sort == "price_asc":
        ranked.sort(key=lambda r: r.property.price_per_night_inr)
    elif sort == "price_desc":
        ranked.sort(key=lambda r: -r.property.price_per_night_inr)
    elif sort == "rating":
        ranked.sort(key=lambda r: -r.property.rating)
    elif sort != "relevance":
        raise ValueError("sort must be relevance|price_asc|price_desc|rating")
    page = ranked[:limit]
    return _envelope([r.to_dict() for r in page], request_id,
                     meta={"total": len(ranked), "page": 1,
                           "weights": weights or DEFAULT_WEIGHTS})


# --------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------

@app.get("/health")
async def health(request: Request):
    return _envelope({"status": "ok", "service": "search"},
                     request.state.request_id)


@app.get("/ready")
async def ready(request: Request):
    return _envelope({"status": "ready", "service": "search",
                      "destinations": len(DESTINATIONS),
                      "properties": len(PROPERTIES)},
                     request.state.request_id)


@app.get("/destinations")
async def destinations(request: Request, q: str = ""):
    rows = [dict(d) for d in DESTINATIONS
            if q.lower() in d["name"].lower() or q.lower() in d["id"]]
    counts: dict[str, int] = {}
    for p in PROPERTIES:
        counts[p.destination_id] = counts.get(p.destination_id, 0) + 1
    for row in rows:
        row["propertyCount"] = counts.get(row["id"], 0)
    return _envelope(rows, request.state.request_id, meta={"total": len(rows)})


@app.get("/search")
async def search_get(request: Request, destination: str | None = None,
                     guests: int = Query(1, ge=1), minPrice: int | None = None,
                     maxPrice: int | None = None, amenities: str = "",
                     type: str | None = None, stars: int | None = None,
                     minRating: float | None = None,
                     cancellation: str | None = None,
                     onlyAvailable: bool = True, sort: str = "relevance",
                     limit: int = Query(20, ge=1, le=100)):
    amen = tuple(a.strip() for a in amenities.split(",") if a.strip())
    props = _filter(list(PROPERTIES), destination=destination, guests=guests,
                    min_price=minPrice, max_price=maxPrice, amenities=amen,
                    type_=type, stars=stars, min_rating=minRating,
                    cancellation=cancellation, only_available=onlyAvailable)
    return _search_result(props, sort=sort, weights=None, amenities=amen,
                          limit=limit, request_id=request.state.request_id)


@app.post("/search")
async def search_post(body: SearchIn, request: Request):
    props = _filter(_source(body.properties), destination=body.destination,
                    guests=body.guests, min_price=body.min_price,
                    max_price=body.max_price, amenities=tuple(body.amenities),
                    type_=body.type, stars=body.stars,
                    min_rating=body.min_rating,
                    cancellation=body.cancellation,
                    only_available=body.only_available)
    return _search_result(props, sort=body.sort, weights=body.weights,
                          amenities=tuple(body.amenities), limit=body.limit,
                          request_id=request.state.request_id)


@app.post("/rank")
async def rank_post(body: SearchIn, request: Request):
    """Rank (payload or embedded) properties without availability filtering
    unless onlyAvailable is set; returns scores + explainable reasons."""
    body.only_available = body.only_available
    return await search_post(body, request)


@app.get("/recommendations/budget")
async def budget_recommendations(
        request: Request,
        budgetPerNight: int = Query(..., gt=0),
        destination: str | None = None, guests: int = Query(1, ge=1),
        nights: int = Query(1, ge=1, le=90),
        limit: int = Query(10, ge=1, le=50)):
    props = _filter(list(PROPERTIES), destination=destination, guests=guests,
                    max_price=budgetPerNight, only_available=True)
    ranked = rank(props, weights={"price": 0.5, "rating": 0.3,
                                  "popularity": 0.1, "amenities": 0.05,
                                  "availability": 0.05}, limit=limit)
    rows = []
    for r in ranked:
        d = r.to_dict()
        d["estimatedTotalInr"] = r.property.price_per_night_inr * nights
        d["withinBudgetPerNight"] = True
        rows.append(d)
    return _envelope(rows, request.state.request_id,
                     meta={"total": len(props), "budgetPerNight": budgetPerNight,
                           "nights": nights})


@app.post("/availability")
async def availability(body: AvailabilityIn, request: Request):
    nights = (body.check_out - body.check_in).days
    if nights <= 0:
        raise ValueError("checkOut must be after checkIn")
    props = _filter(_source(body.properties), destination=body.destination,
                    guests=body.guests, only_available=False)
    available = [p for p in props if p.available_rooms > 0]
    by_dest: dict[str, dict] = {}
    for p in props:
        row = by_dest.setdefault(p.destination_id, {
            "destinationName": p.destination_name, "properties": 0,
            "availableProperties": 0, "availableRooms": 0, "totalRooms": 0})
        row["properties"] += 1
        row["availableProperties"] += 1 if p.available_rooms > 0 else 0
        row["availableRooms"] += p.available_rooms
        row["totalRooms"] += p.total_rooms
    return _envelope({
        "checkIn": body.check_in.isoformat(),
        "checkOut": body.check_out.isoformat(), "nights": nights,
        "readOnly": True,
        "note": "Aggregation only; no inventory is held or mutated.",
        "propertiesConsidered": len(props),
        "availableProperties": len(available),
        "soldOutProperties": len(props) - len(available),
        "availableRooms": sum(p.available_rooms for p in props),
        "totalRooms": sum(p.total_rooms for p in props),
        "byDestination": by_dest,
        "cheapestAvailable": (
            min(available, key=lambda p: p.price_per_night_inr).to_dict()
            if available else None),
    }, request.state.request_id)


@app.get("/analytics/occupancy")
async def analytics_occupancy(request: Request):
    return _envelope(occupancy_analytics(list(PROPERTIES)),
                     request.state.request_id)


@app.get("/analytics/destinations/popularity")
async def analytics_popularity(request: Request):
    return _envelope(destination_popularity(list(PROPERTIES)),
                     request.state.request_id)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "5402")))
