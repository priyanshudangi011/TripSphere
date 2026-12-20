"""Explainable property ranking with configurable weights.

Score = weighted sum of normalised [0,1] components:
  price      cheaper is better (min-max within the candidate set)
  rating     rating/5, lightly damped by review count
  popularity popularity/100
  amenities  fraction of requested amenities present (or amenity richness
             when none requested)
  availability available/total rooms
Weights are normalised to sum to 1. Every result carries human-readable
reasons naming the components that drove its rank. Read-only: ranking never
mutates inventory.
"""
from __future__ import annotations

from dataclasses import dataclass

from .dataset import Property

DEFAULT_WEIGHTS: dict[str, float] = {
    "price": 0.35, "rating": 0.30, "popularity": 0.15,
    "amenities": 0.10, "availability": 0.10,
}


@dataclass(frozen=True)
class RankedProperty:
    property: Property
    score: float
    components: dict[str, float]
    reasons: tuple[str, ...]

    def to_dict(self) -> dict:
        d = self.property.to_dict()
        d.update({"score": round(self.score, 4),
                  "scoreComponents": {k: round(v, 4)
                                      for k, v in self.components.items()},
                  "reasons": list(self.reasons)})
        return d


def normalise_weights(weights: dict[str, float] | None) -> dict[str, float]:
    merged = dict(DEFAULT_WEIGHTS)
    if weights:
        unknown = set(weights) - set(DEFAULT_WEIGHTS)
        if unknown:
            raise ValueError(f"unknown weight keys: {sorted(unknown)}")
        for k, v in weights.items():
            if isinstance(v, bool) or not isinstance(v, (int, float)) or v < 0:
                raise ValueError(f"weight {k} must be a number >= 0")
            merged[k] = float(v)
    total = sum(merged.values())
    if total <= 0:
        raise ValueError("at least one weight must be > 0")
    return {k: v / total for k, v in merged.items()}


def _reasons(p: Property, comp: dict[str, float],
             requested: tuple[str, ...], cheapest: int) -> list[str]:
    reasons: list[str] = []
    if p.price_per_night_inr == cheapest:
        reasons.append(f"Lowest price in results at INR {p.price_per_night_inr}/night")
    elif comp["price"] >= 0.7:
        reasons.append(f"Good value at INR {p.price_per_night_inr}/night")
    if p.rating >= 4.5:
        reasons.append(f"Highly rated {p.rating:.1f}/5 from {p.review_count} reviews")
    elif p.rating >= 4.2:
        reasons.append(f"Well rated {p.rating:.1f}/5 from {p.review_count} reviews")
    if p.popularity >= 85:
        reasons.append(f"Very popular destination pick (popularity {p.popularity}/100)")
    if requested:
        matched = [a for a in requested if a in p.amenities]
        if matched:
            reasons.append(f"Matches {len(matched)}/{len(requested)} requested "
                           f"amenities: {', '.join(matched)}")
    elif len(p.amenities) >= 5:
        reasons.append(f"Rich amenities: {', '.join(p.amenities[:5])}")
    if p.available_rooms == 0:
        reasons.append("Currently sold out for these dates")
    elif p.available_rooms <= 3:
        reasons.append(f"Only {p.available_rooms} room(s) left")
    else:
        reasons.append(f"{p.available_rooms} rooms available")
    if p.cancellation_policy == "free":
        reasons.append("Free cancellation")
    return reasons


def rank(properties: list[Property],
         weights: dict[str, float] | None = None,
         requested_amenities: tuple[str, ...] = (),
         limit: int | None = None) -> list[RankedProperty]:
    if not properties:
        return []
    w = normalise_weights(weights)
    prices = [p.price_per_night_inr for p in properties]
    lo, hi = min(prices), max(prices)
    span = hi - lo
    ranked: list[RankedProperty] = []
    for p in properties:
        price_score = 1.0 if span == 0 else 1 - (p.price_per_night_inr - lo) / span
        # Rating damped toward 0.5 for very low review counts.
        confidence = min(1.0, p.review_count / 200)
        rating_score = (p.rating / 5) * (0.7 + 0.3 * confidence)
        if requested_amenities:
            amenity_score = (sum(1 for a in requested_amenities
                                 if a in p.amenities) / len(requested_amenities))
        else:
            amenity_score = min(1.0, len(p.amenities) / 6)
        availability_score = (p.available_rooms / p.total_rooms
                              if p.total_rooms else 0.0)
        comp = {"price": price_score, "rating": rating_score,
                "popularity": p.popularity / 100,
                "amenities": amenity_score,
                "availability": availability_score}
        score = sum(w[k] * comp[k] for k in comp)
        ranked.append(RankedProperty(
            property=p, score=score, components=comp,
            reasons=tuple(_reasons(p, comp, requested_amenities, lo))))
    ranked.sort(key=lambda r: (-r.score, r.property.price_per_night_inr,
                               r.property.id))
    return ranked[:limit] if limit else ranked
