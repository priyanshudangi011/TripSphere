from datetime import date
from decimal import Decimal

import pytest

from pricing.engine import (
    RULES_VERSION, CancellationRequest, PricingError, QuoteRequest,
    cancellation_quote, money, quote,
)

D = Decimal


def q(**kw):
    defaults = dict(base_rate=D("1000.00"), check_in=date(2026, 3, 2),  # Monday
                    check_out=date(2026, 3, 3), guests=2, rooms=1)
    defaults.update(kw)
    return quote(QuoteRequest(**defaults))


# --- basics / precision ----------------------------------------------------

def test_plain_weekday_night_no_multipliers():
    r = q()
    assert r.night_count == 1
    assert r.subtotal == D("1000.00")
    assert r.gst == D("120.00") and r.service_fee == D("50.00")
    assert r.total == D("1170.00")
    assert r.rules_version == RULES_VERSION == "v1"


def test_all_money_fields_are_decimal():
    r = q(guests=4, extra_beds=1, promo_code="TRIP10")
    for v in (r.subtotal, r.promo_discount, r.taxable_amount, r.gst,
              r.service_fee, r.total, r.nights[0].adjusted_rate,
              r.nights[0].night_total):
        assert isinstance(v, Decimal) and not isinstance(v, float)


def test_float_input_rejected():
    with pytest.raises(TypeError):
        q(base_rate=1000.0)  # noqa: float must never enter money math
    with pytest.raises(TypeError):
        q(occupancy_rate=0.8)


def test_half_up_rounding_to_paise():
    # 333.335 -> 333.34 under HALF_UP (banker's would give 333.34 too;
    # use 2.5 paise case: 100.005 -> 100.01 HALF_UP vs 100.00 HALF_EVEN)
    assert money(D("100.005")) == D("100.01")
    assert money(D("100.004")) == D("100.00")
    r = q(base_rate=D("999.99"), check_in=date(2026, 3, 6),  # Friday
          check_out=date(2026, 3, 7))
    # 999.99 * 1.15 = 1149.9885 -> 1149.99
    assert r.nights[0].adjusted_rate == D("1149.99")


def test_breakdown_sums_exactly():
    r = q(base_rate=D("3333.33"), check_in=date(2026, 12, 24),
          check_out=date(2026, 12, 29), guests=5, rooms=2, extra_beds=1,
          occupancy_rate=D("0.9"), promo_code="TRIP10")
    assert sum(n.night_total for n in r.nights) == r.subtotal
    assert r.subtotal - r.promo_discount == r.taxable_amount
    assert r.taxable_amount + r.gst + r.service_fee == r.total


# --- multipliers stacking ---------------------------------------------------

def test_weekend_friday_saturday_only():
    r = q(check_in=date(2026, 3, 5), check_out=date(2026, 3, 9))  # Thu..Sun nights
    mults = [str(n.weekend_multiplier) for n in r.nights]
    assert mults == ["1", "1.15", "1.15", "1"]


def test_seasonal_peak_and_high():
    dec = q(check_in=date(2026, 12, 7), check_out=date(2026, 12, 8))  # Monday
    may = q(check_in=date(2026, 5, 4), check_out=date(2026, 5, 5))    # Monday
    jan = q(check_in=date(2027, 1, 4), check_out=date(2027, 1, 5))    # Monday
    assert dec.nights[0].adjusted_rate == D("1250.00")
    assert may.nights[0].adjusted_rate == D("1100.00")
    assert jan.nights[0].adjusted_rate == D("1250.00")


def test_weekend_seasonal_occupancy_stack_multiplicatively():
    # Fri 2026-12-25: 1000 * 1.25 * 1.15 * 1.12 = 1610.00
    r = q(check_in=date(2026, 12, 25), check_out=date(2026, 12, 26),
          occupancy_rate=D("0.71"))
    n = r.nights[0]
    assert (n.seasonal_multiplier, n.weekend_multiplier,
            n.occupancy_multiplier) == (D("1.25"), D("1.15"), D("1.12"))
    assert n.adjusted_rate == D("1610.00")


def test_occupancy_threshold_is_strictly_above_70():
    at = q(occupancy_rate=D("0.70"))
    above = q(occupancy_rate=D("0.7001"))
    assert at.nights[0].occupancy_multiplier == D("1")
    assert above.nights[0].adjusted_rate == D("1120.00")


def test_per_night_occupancy_mapping():
    r = q(check_in=date(2026, 3, 2), check_out=date(2026, 3, 4),
          occupancy_rate={"2026-03-03": "0.95"})
    assert r.nights[0].occupancy_multiplier == D("1")
    assert r.nights[1].occupancy_multiplier == D("1.12")


# --- guests / beds / rooms ---------------------------------------------------

def test_extra_guest_surcharge_beyond_two_per_room():
    assert q(guests=2).nights[0].extra_guest_charge == D("0.00")
    assert q(guests=3).nights[0].extra_guest_charge == D("800.00")
    # 2 rooms include 4 guests; 5th guest pays
    r = q(guests=5, rooms=2)
    assert r.extra_guests == 1
    assert r.nights[0].extra_guest_charge == D("800.00")
    assert r.nights[0].room_charge == D("2000.00")


def test_extra_bed_flat_unmultiplied():
    r = q(check_in=date(2026, 12, 25), check_out=date(2026, 12, 26),
          extra_beds=2)
    assert r.nights[0].extra_bed_charge == D("2000.00")


# --- promo -------------------------------------------------------------------

def test_promo_ten_percent_under_cap():
    r = q(base_rate=D("10000"), promo_code="TRIP10")
    assert r.promo_discount == D("1000.00")
    assert r.taxable_amount == D("9000.00")


def test_promo_cap_3000():
    r = q(base_rate=D("100000"), promo_code="trip10")  # case-insensitive
    assert r.promo_discount == D("3000.00")
    assert r.promo_code == "TRIP10"


def test_unknown_promo_rejected():
    with pytest.raises(PricingError):
        q(promo_code="NOPE50")


# --- multi-night --------------------------------------------------------------

def test_multi_night_half_open():
    r = q(check_in=date(2026, 3, 2), check_out=date(2026, 3, 5))
    assert [n.date.isoformat() for n in r.nights] == [
        "2026-03-02", "2026-03-03", "2026-03-04"]
    assert r.subtotal == D("3000.00")


def test_snapshot_money_is_2dp_strings():
    snap = q(promo_code="TRIP10").snapshot()
    assert snap["rulesVersion"] == "v1"
    for key in ("subtotal", "promoDiscount", "taxableAmount", "gst",
                "serviceFee", "total"):
        assert isinstance(snap[key], str)
        assert len(snap[key].split(".")[1]) == 2


# --- validation / malformed ---------------------------------------------------

@pytest.mark.parametrize("kw", [
    dict(check_out=date(2026, 3, 2)),                    # zero nights
    dict(check_in=date(2026, 3, 3), check_out=date(2026, 3, 2)),
    dict(base_rate=D("0")), dict(base_rate=D("-5")),
    dict(base_rate="not-a-number"), dict(guests=0), dict(rooms=0),
    dict(extra_beds=-1), dict(occupancy_rate=D("1.5")),
    dict(occupancy_rate=D("-0.1")), dict(currency="USD"),
    dict(check_out=date(2026, 9, 1)),                    # > 90 nights
])
def test_invalid_requests_raise(kw):
    with pytest.raises((PricingError, TypeError)):
        q(**kw)


# --- cancellation -------------------------------------------------------------

def cancel(days_before, paid="11700.00", room="10000.00"):
    check_in = date(2026, 4, 20)
    from datetime import timedelta
    return cancellation_quote(CancellationRequest(
        check_in=check_in, cancel_on=check_in - timedelta(days=days_before),
        amount_paid=D(paid), room_total=D(room)))


@pytest.mark.parametrize("days,rate,tier", [
    (30, "0", "free_cancellation"), (8, "0", "free_cancellation"),
    (7, "0.25", "25_percent"), (3, "0.25", "25_percent"),
    (2, "0.50", "50_percent"), (1, "0.50", "50_percent"),
    (0, "1", "100_percent"), (-1, "1", "100_percent"),
])
def test_cancellation_tiers(days, rate, tier):
    r = cancel(days)
    assert r.penalty_rate == D(rate) and r.tier == tier
    assert r.days_before_check_in == days


def test_refund_taxes_refunded_proportionally():
    r = cancel(5)  # 25%: room penalty 2500, taxes/fees 1700 -> retain 425
    assert r.room_penalty == D("2500.00")
    assert r.taxes_and_fees == D("1700.00")
    assert r.taxes_and_fees_retained == D("425.00")
    assert r.total_retained == D("2925.00")
    assert r.refund == D("8775.00")  # = 75% of amount paid
    assert r.refund + r.total_retained == r.amount_paid


def test_refund_free_and_full():
    assert cancel(10).refund == D("11700.00")
    full = cancel(0)
    assert full.refund == D("0.00") and full.total_retained == D("11700.00")


def test_cancellation_validation():
    with pytest.raises(PricingError):
        cancel(5, paid="100.00", room="200.00")  # room > paid
    with pytest.raises(TypeError):
        cancellation_quote(CancellationRequest(
            check_in=date(2026, 4, 20), cancel_on=date(2026, 4, 1),
            amount_paid=11700.0, room_total=D("10000")))
