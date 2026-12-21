"""FastAPI app for the pricing service (port 5401).

Money crosses the wire as 2dp strings. JSON numbers for money fields are
accepted but converted via ``str()`` first, so no binary float arithmetic
ever happens; the engine itself rejects ``float``.
"""
from __future__ import annotations

import os
import hmac
import uuid
from datetime import date
from decimal import Decimal
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, field_validator

from .engine import (
    RULES_VERSION, CancellationRequest, PricingError, QuoteRequest,
    cancellation_quote, quote,
)

app = FastAPI(title="TripSphere Pricing Service", version=RULES_VERSION)


def _envelope(data: Any, request_id: str) -> dict:
    return {"success": True, "data": data, "meta": {"requestId": request_id}}


def _error(code: str, message: str, request_id: str, status: int) -> JSONResponse:
    return JSONResponse(status_code=status, content={
        "success": False,
        "error": {"code": code, "message": message},
        "meta": {"requestId": request_id},
    })


@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or str(uuid.uuid4())
    request.state.request_id = request_id
    token = os.environ.get("SERVICE_TOKEN")
    if token and request.url.path not in {"/health", "/ready"}:
        supplied = request.headers.get("x-service-token", "")
        if not hmac.compare_digest(supplied.encode(), token.encode()):
            response = _error("UNAUTHORIZED", "missing or invalid service token", request_id, 401)
            response.headers["x-request-id"] = request_id
            return response
    response = await call_next(request)
    response.headers["x-request-id"] = request_id
    return response


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    rid = getattr(request.state, "request_id", str(uuid.uuid4()))
    first = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(p) for p in first.get("loc", []) if p != "body")
    msg = f"{loc}: {first.get('msg', 'invalid input')}" if loc else "invalid input"
    return _error("VALIDATION_ERROR", msg, rid, 422)


@app.exception_handler(PricingError)
async def pricing_error_handler(request: Request, exc: PricingError):
    rid = getattr(request.state, "request_id", str(uuid.uuid4()))
    return _error("PRICING_ERROR", str(exc), rid, 400)


@app.exception_handler(Exception)
async def unhandled_handler(request: Request, exc: Exception):
    rid = getattr(request.state, "request_id", str(uuid.uuid4()))
    return _error("INTERNAL_ERROR", "internal error", rid, 500)


def _money_field(v: Any) -> Any:
    # Convert JSON numbers through str() so Decimal sees the decimal text,
    # never the binary float value. Strings/ints pass through unchanged.
    if isinstance(v, float):
        return str(v)
    return v


class QuoteIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    base_rate: Decimal = Field(alias="baseRate", gt=0)
    nightly_rates: dict[str, Decimal] | None = Field(default=None, alias="nightlyRates")
    check_in: date = Field(alias="checkIn")
    check_out: date = Field(alias="checkOut")
    guests: int = Field(default=2, ge=1, le=50)
    rooms: int = Field(default=1, ge=1, le=20)
    occupancy_rate: Decimal | dict[str, Decimal] | None = Field(
        default=None, alias="occupancyRate")
    extra_beds: int = Field(default=0, alias="extraBeds", ge=0, le=20)
    promo_code: str | None = Field(default=None, alias="promoCode", max_length=32)
    currency: str = "INR"

    _coerce = field_validator("base_rate", "nightly_rates", "occupancy_rate", mode="before")(
        classmethod(lambda cls, v: _money_field(v) if not isinstance(v, dict)
                    else {k: _money_field(x) for k, x in v.items()}))


class CancellationIn(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    check_in: date = Field(alias="checkIn")
    cancel_on: date = Field(alias="cancelOn")
    amount_paid: Decimal = Field(alias="amountPaid", ge=0)
    room_total: Decimal = Field(alias="roomTotal", ge=0)
    currency: str = "INR"

    _coerce = field_validator("amount_paid", "room_total", mode="before")(
        classmethod(lambda cls, v: _money_field(v)))


@app.get("/health")
async def health(request: Request):
    return _envelope({"status": "ok", "service": "pricing",
                      "rulesVersion": RULES_VERSION}, request.state.request_id)


@app.get("/ready")
async def ready(request: Request):
    # Stateless pure computation: ready as soon as the process serves.
    return _envelope({"status": "ready", "service": "pricing",
                      "rulesVersion": RULES_VERSION}, request.state.request_id)


@app.post("/quote")
async def post_quote(body: QuoteIn, request: Request):
    result = quote(QuoteRequest(
        base_rate=body.base_rate, check_in=body.check_in, check_out=body.check_out,
        guests=body.guests, rooms=body.rooms, occupancy_rate=body.occupancy_rate,
        extra_beds=body.extra_beds, promo_code=body.promo_code,
        currency=body.currency, nightly_rates=body.nightly_rates))
    return _envelope(result.snapshot(), request.state.request_id)


@app.post("/cancellation-quote")
async def post_cancellation_quote(body: CancellationIn, request: Request):
    result = cancellation_quote(CancellationRequest(
        check_in=body.check_in, cancel_on=body.cancel_on,
        amount_paid=body.amount_paid, room_total=body.room_total,
        currency=body.currency))
    return _envelope(result.snapshot(), request.state.request_id)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "5401")))
