"""TripSphere pricing engine — rules v1 (see ../../CONTRACT.md).

Money invariants
----------------
* ``decimal.Decimal`` ONLY. ``float`` inputs are rejected with ``TypeError``
  so binary floating point can never leak into a calculation.
* Every monetary component is quantised to paise (2 dp) with
  ``ROUND_HALF_UP`` at the point it is produced, and totals are sums of
  already-rounded components, so a breakdown always adds up exactly.

Rules v1 (CONTRACT.md)
----------------------
* Weekend nights (Fri/Sat, property-local) ......... +15%  (x1.15)
* Seasonal: Dec/Jan +25% (x1.25), Apr-Jun +10% (x1.10)
* Occupancy > 70% .................................. +12%  (x1.12)
  Multipliers stack multiplicatively: base * seasonal * weekend * occupancy.
* Extra guest beyond 2 included per room ........... INR 800 / guest / night
* Extra bed ........................................ INR 1000 / bed / night
  (contract is silent on the amount; documented extension, flat, unmultiplied)
* Promo TRIP10 ..................................... 10% off, capped INR 3000
  (applied to the pre-tax subtotal)
* GST .............................................. 12% of discounted subtotal
* Service fee ...................................... 5% of discounted subtotal
* Cancellation (days before check-in): >7 free, 3-7 -> 25%, 1-2 -> 50%,
  <1 -> 100% of room total; taxes/fees refunded proportionally, i.e.
  refund = (1 - penalty_rate) * amount_paid, with the retained taxes/fees
  shown explicitly in the breakdown.
* Nights are half-open [check_in, check_out).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Mapping, Union

RULES_VERSION = "v1"
PAISE = Decimal("0.01")
ZERO = Decimal("0.00")

WEEKEND_MULTIPLIER = Decimal("1.15")
SEASONAL_PEAK_MULTIPLIER = Decimal("1.25")   # Dec, Jan
SEASONAL_HIGH_MULTIPLIER = Decimal("1.10")   # Apr, May, Jun
OCCUPANCY_THRESHOLD = Decimal("0.70")
OCCUPANCY_MULTIPLIER = Decimal("1.12")
INCLUDED_GUESTS_PER_ROOM = 2
EXTRA_GUEST_FEE = Decimal("800.00")          # per extra guest per night
EXTRA_BED_FEE = Decimal("1000.00")           # per extra bed per night
GST_RATE = Decimal("0.12")
SERVICE_FEE_RATE = Decimal("0.05")
MAX_NIGHTS = 90

PROMOTIONS: dict[str, tuple[Decimal, Decimal]] = {
    # code -> (fraction off, cap INR)
    "TRIP10": (Decimal("0.10"), Decimal("3000.00")),
}

MoneyLike = Union[Decimal, int, str]


class PricingError(ValueError):
    """Domain validation error (bad dates, unknown promo, ...)."""


def to_decimal(value: MoneyLike, field_name: str) -> Decimal:
    """Coerce Decimal/int/str to Decimal; reject float and bool outright."""
    if isinstance(value, bool) or isinstance(value, float):
        raise TypeError(
            f"{field_name} must be Decimal/int/str, not {type(value).__name__} "
            "(float is forbidden for money)"
        )
    if isinstance(value, Decimal):
        result = value
    elif isinstance(value, int):
        result = Decimal(value)
    elif isinstance(value, str):
        try:
            result = Decimal(value.strip())
        except InvalidOperation as exc:
            raise PricingError(f"{field_name} is not a valid decimal: {value!r}") from exc
    else:
        raise TypeError(f"{field_name} must be Decimal/int/str, not {type(value).__name__}")
    if not result.is_finite():
        raise PricingError(f"{field_name} must be finite")
    return result


def money(value: Decimal) -> Decimal:
    """Quantise to paise, ROUND_HALF_UP."""
    return value.quantize(PAISE, rounding=ROUND_HALF_UP)


def _fmt(value: Decimal) -> str:
    return str(money(value))


def seasonal_multiplier(day: date) -> Decimal:
    if day.month in (12, 1):
        return SEASONAL_PEAK_MULTIPLIER
    if day.month in (4, 5, 6):
        return SEASONAL_HIGH_MULTIPLIER
    return Decimal("1")


def is_weekend_night(day: date) -> bool:
    """Friday (4) and Saturday (5) nights are weekend nights."""
    return day.weekday() in (4, 5)


@dataclass(frozen=True)
class QuoteRequest:
    base_rate: MoneyLike                 # per room per night, INR
    check_in: date
    check_out: date
    guests: int = 2
    rooms: int = 1
    # Scalar occupancy 0..1 applied to every night, or per-night mapping
    # {date or "YYYY-MM-DD": rate}. Missing nights default to 0.
    occupancy_rate: Union[MoneyLike, Mapping[object, MoneyLike], None] = None
    extra_beds: int = 0
    promo_code: str | None = None
    currency: str = "INR"
    nightly_rates: Mapping[str, MoneyLike] | None = None


@dataclass(frozen=True)
class NightBreakdown:
    date: date
    base_rate: Decimal
    seasonal_multiplier: Decimal
    weekend_multiplier: Decimal
    occupancy_multiplier: Decimal
    occupancy_rate: Decimal
    adjusted_rate: Decimal        # per room, after multipliers, rounded
    rooms: int
    room_charge: Decimal          # adjusted_rate * rooms
    extra_guest_charge: Decimal
    extra_bed_charge: Decimal
    night_total: Decimal

    def to_dict(self) -> dict:
        return {
            "date": self.date.isoformat(),
            "baseRate": _fmt(self.base_rate),
            "seasonalMultiplier": str(self.seasonal_multiplier),
            "weekendMultiplier": str(self.weekend_multiplier),
            "occupancyMultiplier": str(self.occupancy_multiplier),
            "occupancyRate": str(self.occupancy_rate),
            "adjustedRate": _fmt(self.adjusted_rate),
            "rooms": self.rooms,
            "roomCharge": _fmt(self.room_charge),
            "extraGuestCharge": _fmt(self.extra_guest_charge),
            "extraBedCharge": _fmt(self.extra_bed_charge),
            "nightTotal": _fmt(self.night_total),
        }


@dataclass(frozen=True)
class Quote:
    rules_version: str
    currency: str
    check_in: date
    check_out: date
    nights: tuple[NightBreakdown, ...]
    guests: int
    rooms: int
    extra_guests: int
    extra_beds: int
    subtotal: Decimal             # sum of night totals, pre-promo
    promo_code: str | None
    promo_discount: Decimal
    taxable_amount: Decimal       # subtotal - promo_discount
    gst: Decimal
    service_fee: Decimal
    total: Decimal

    @property
    def night_count(self) -> int:
        return len(self.nights)

    def snapshot(self) -> dict:
        """JSON-safe, versioned quote snapshot (all money as 2dp strings)."""
        return {
            "rulesVersion": self.rules_version,
            "currency": self.currency,
            "checkIn": self.check_in.isoformat(),
            "checkOut": self.check_out.isoformat(),
            "nightCount": self.night_count,
            "guests": self.guests,
            "rooms": self.rooms,
            "extraGuests": self.extra_guests,
            "extraBeds": self.extra_beds,
            "nightlyBreakdown": [n.to_dict() for n in self.nights],
            "subtotal": _fmt(self.subtotal),
            "promoCode": self.promo_code,
            "promoDiscount": _fmt(self.promo_discount),
            "taxableAmount": _fmt(self.taxable_amount),
            "gstRate": str(GST_RATE),
            "gst": _fmt(self.gst),
            "serviceFeeRate": str(SERVICE_FEE_RATE),
            "serviceFee": _fmt(self.service_fee),
            "total": _fmt(self.total),
        }


def _occupancy_for(req: QuoteRequest, day: date) -> Decimal:
    occ = req.occupancy_rate
    if occ is None:
        return Decimal("0")
    if isinstance(occ, Mapping):
        raw = occ.get(day, occ.get(day.isoformat(), Decimal("0")))
        rate = to_decimal(raw, "occupancy_rate")  # type: ignore[arg-type]
    else:
        rate = to_decimal(occ, "occupancy_rate")
    if rate < 0 or rate > 1:
        raise PricingError("occupancy_rate must be between 0 and 1")
    return rate


def _validate(req: QuoteRequest) -> Decimal:
    base = to_decimal(req.base_rate, "base_rate")
    if base <= 0:
        raise PricingError("base_rate must be > 0")
    if not isinstance(req.check_in, date) or not isinstance(req.check_out, date):
        raise PricingError("check_in/check_out must be dates")
    nights = (req.check_out - req.check_in).days
    if nights <= 0:
        raise PricingError("check_out must be after check_in (half-open nights)")
    if nights > MAX_NIGHTS:
        raise PricingError(f"stay exceeds maximum of {MAX_NIGHTS} nights")
    for name, val, lo in (("guests", req.guests, 1), ("rooms", req.rooms, 1),
                          ("extra_beds", req.extra_beds, 0)):
        if isinstance(val, bool) or not isinstance(val, int) or val < lo:
            raise PricingError(f"{name} must be an integer >= {lo}")
    if req.currency != "INR":
        raise PricingError("only INR is supported in rules v1")
    if req.promo_code is not None and req.promo_code.upper() not in PROMOTIONS:
        raise PricingError(f"unknown promo code: {req.promo_code!r}")
    return base


def quote(req: QuoteRequest) -> Quote:
    base = _validate(req)
    extra_guests = max(0, req.guests - INCLUDED_GUESTS_PER_ROOM * req.rooms)
    guest_charge = money(EXTRA_GUEST_FEE * extra_guests)
    bed_charge = money(EXTRA_BED_FEE * req.extra_beds)

    nights: list[NightBreakdown] = []
    day = req.check_in
    while day < req.check_out:
        nightly_base = to_decimal((req.nightly_rates or {}).get(day.isoformat(), base), "nightly_rate")
        if nightly_base <= 0:
            raise PricingError("nightly_rate must be > 0")
        seasonal = seasonal_multiplier(day)
        weekend = WEEKEND_MULTIPLIER if is_weekend_night(day) else Decimal("1")
        occ_rate = _occupancy_for(req, day)
        occ_mult = OCCUPANCY_MULTIPLIER if occ_rate > OCCUPANCY_THRESHOLD else Decimal("1")
        adjusted = money(nightly_base * seasonal * weekend * occ_mult)
        room_charge = money(adjusted * req.rooms)
        nights.append(NightBreakdown(
            date=day, base_rate=money(nightly_base), seasonal_multiplier=seasonal,
            weekend_multiplier=weekend, occupancy_multiplier=occ_mult,
            occupancy_rate=occ_rate, adjusted_rate=adjusted, rooms=req.rooms,
            room_charge=room_charge, extra_guest_charge=guest_charge,
            extra_bed_charge=bed_charge,
            night_total=money(room_charge + guest_charge + bed_charge),
        ))
        day += timedelta(days=1)

    subtotal = money(sum((n.night_total for n in nights), ZERO))
    promo_code = req.promo_code.upper() if req.promo_code else None
    discount = ZERO
    if promo_code:
        fraction, cap = PROMOTIONS[promo_code]
        discount = min(money(subtotal * fraction), cap)
    taxable = money(subtotal - discount)
    gst = money(taxable * GST_RATE)
    service_fee = money(taxable * SERVICE_FEE_RATE)
    total = money(taxable + gst + service_fee)
    return Quote(
        rules_version=RULES_VERSION, currency=req.currency,
        check_in=req.check_in, check_out=req.check_out, nights=tuple(nights),
        guests=req.guests, rooms=req.rooms, extra_guests=extra_guests,
        extra_beds=req.extra_beds, subtotal=subtotal, promo_code=promo_code,
        promo_discount=discount, taxable_amount=taxable, gst=gst,
        service_fee=service_fee, total=total,
    )


# --------------------------------------------------------------------------
# Cancellation / refund
# --------------------------------------------------------------------------

@dataclass(frozen=True)
class CancellationRequest:
    check_in: date
    cancel_on: date
    amount_paid: MoneyLike        # total actually paid (room + taxes + fees)
    room_total: MoneyLike         # discounted pre-tax room total
    currency: str = "INR"


@dataclass(frozen=True)
class CancellationQuote:
    rules_version: str
    currency: str
    days_before_check_in: int
    penalty_rate: Decimal
    tier: str
    amount_paid: Decimal
    room_total: Decimal
    taxes_and_fees: Decimal
    room_penalty: Decimal
    taxes_and_fees_retained: Decimal
    total_retained: Decimal       # cancellation fee kept by platform/property
    refund: Decimal

    def snapshot(self) -> dict:
        return {
            "rulesVersion": self.rules_version,
            "currency": self.currency,
            "daysBeforeCheckIn": self.days_before_check_in,
            "tier": self.tier,
            "penaltyRate": str(self.penalty_rate),
            "amountPaid": _fmt(self.amount_paid),
            "roomTotal": _fmt(self.room_total),
            "taxesAndFees": _fmt(self.taxes_and_fees),
            "roomPenalty": _fmt(self.room_penalty),
            "taxesAndFeesRetained": _fmt(self.taxes_and_fees_retained),
            "cancellationFee": _fmt(self.total_retained),
            "refund": _fmt(self.refund),
        }


def penalty_for_days(days_before: int) -> tuple[Decimal, str]:
    """Tiers: >7 free; 3-7 -> 25%; 1-2 -> 50%; <1 -> 100%."""
    if days_before > 7:
        return Decimal("0"), "free_cancellation"
    if days_before >= 3:
        return Decimal("0.25"), "25_percent"
    if days_before >= 1:
        return Decimal("0.50"), "50_percent"
    return Decimal("1"), "100_percent"


def cancellation_quote(req: CancellationRequest) -> CancellationQuote:
    paid = money(to_decimal(req.amount_paid, "amount_paid"))
    room = money(to_decimal(req.room_total, "room_total"))
    if paid < 0 or room < 0:
        raise PricingError("amount_paid and room_total must be >= 0")
    if room > paid:
        raise PricingError("room_total cannot exceed amount_paid")
    if req.currency != "INR":
        raise PricingError("only INR is supported in rules v1")
    days = (req.check_in - req.cancel_on).days
    rate, tier = penalty_for_days(days)
    taxes_fees = money(paid - room)
    room_penalty = money(room * rate)
    taxes_retained = money(taxes_fees * rate)
    retained = money(room_penalty + taxes_retained)
    refund = money(paid - retained)
    return CancellationQuote(
        rules_version=RULES_VERSION, currency=req.currency,
        days_before_check_in=days, penalty_rate=rate, tier=tier,
        amount_paid=paid, room_total=room, taxes_and_fees=taxes_fees,
        room_penalty=room_penalty, taxes_and_fees_retained=taxes_retained,
        total_retained=retained, refund=refund,
    )
