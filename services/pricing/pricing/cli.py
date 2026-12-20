"""CLI: python -m pricing.cli quote --input sample_input.json
       python -m pricing.cli cancellation-quote --input cancel.json
       cat sample_input.json | python -m pricing.cli quote   (stdin)

Input JSON uses the same camelCase fields as the HTTP API. Money may be a
string ("4500.00", preferred) or a JSON number (converted via str()).
Output is the quote snapshot JSON on stdout. Errors go to stderr, exit 2.
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from decimal import Decimal, InvalidOperation

from .engine import (
    CancellationRequest, PricingError, QuoteRequest, cancellation_quote, quote,
)


def _dec(value, name: str) -> Decimal:
    if isinstance(value, bool) or value is None:
        raise PricingError(f"{name} is required and must be a number/string")
    try:
        return Decimal(str(value)) if isinstance(value, (int, float)) else Decimal(value)
    except (InvalidOperation, TypeError) as exc:
        raise PricingError(f"{name} is not a valid decimal: {value!r}") from exc


def _date(value, name: str) -> date:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError) as exc:
        raise PricingError(f"{name} must be YYYY-MM-DD, got {value!r}") from exc


def run_quote(payload: dict) -> dict:
    occ = payload.get("occupancyRate")
    if isinstance(occ, dict):
        occ = {k: _dec(v, "occupancyRate") for k, v in occ.items()}
    elif occ is not None:
        occ = _dec(occ, "occupancyRate")
    result = quote(QuoteRequest(
        base_rate=_dec(payload.get("baseRate"), "baseRate"),
        check_in=_date(payload.get("checkIn"), "checkIn"),
        check_out=_date(payload.get("checkOut"), "checkOut"),
        guests=payload.get("guests", 2), rooms=payload.get("rooms", 1),
        occupancy_rate=occ, extra_beds=payload.get("extraBeds", 0),
        promo_code=payload.get("promoCode"),
        currency=payload.get("currency", "INR")))
    return result.snapshot()


def run_cancellation(payload: dict) -> dict:
    result = cancellation_quote(CancellationRequest(
        check_in=_date(payload.get("checkIn"), "checkIn"),
        cancel_on=_date(payload.get("cancelOn"), "cancelOn"),
        amount_paid=_dec(payload.get("amountPaid"), "amountPaid"),
        room_total=_dec(payload.get("roomTotal"), "roomTotal"),
        currency=payload.get("currency", "INR")))
    return result.snapshot()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pricing.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("quote", "cancellation-quote"):
        p = sub.add_parser(name)
        p.add_argument("--input", help="JSON file path; omit or '-' for stdin")
    args = parser.parse_args(argv)

    try:
        raw = (sys.stdin.read() if not args.input or args.input == "-"
               else open(args.input, encoding="utf-8").read())
        payload = json.loads(raw)
        if not isinstance(payload, dict):
            raise PricingError("input must be a JSON object")
        out = run_quote(payload) if args.command == "quote" else run_cancellation(payload)
    except (PricingError, TypeError, json.JSONDecodeError, OSError) as exc:
        print(json.dumps({"success": False,
                          "error": {"code": "PRICING_ERROR", "message": str(exc)}}),
              file=sys.stderr)
        return 2
    print(json.dumps(out, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
