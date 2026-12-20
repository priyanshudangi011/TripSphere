"""Read-only analytics over the property read model (never mutates stock)."""
from __future__ import annotations

from collections import defaultdict

from .dataset import DESTINATIONS, Property


def occupancy_analytics(properties: list[Property]) -> dict:
    total_rooms = sum(p.total_rooms for p in properties)
    available = sum(p.available_rooms for p in properties)
    occupied = total_rooms - available
    by_dest: dict[str, dict] = {}
    grouped: dict[str, list[Property]] = defaultdict(list)
    for p in properties:
        grouped[p.destination_id].append(p)
    for dest_id, props in grouped.items():
        t = sum(p.total_rooms for p in props)
        a = sum(p.available_rooms for p in props)
        by_dest[dest_id] = {
            "destinationName": props[0].destination_name,
            "properties": len(props), "totalRooms": t, "availableRooms": a,
            "occupancyRate": round(1 - a / t, 4) if t else 0.0,
            "soldOutProperties": sum(1 for p in props if p.available_rooms == 0),
        }
    high = sorted(properties, key=lambda p: -p.occupancy_rate)[:5]
    return {
        "properties": len(properties), "totalRooms": total_rooms,
        "availableRooms": available, "occupiedRooms": occupied,
        "overallOccupancyRate": round(occupied / total_rooms, 4) if total_rooms else 0.0,
        "soldOutProperties": sum(1 for p in properties if p.available_rooms == 0),
        "byDestination": by_dest,
        "highestOccupancy": [{"id": p.id, "name": p.name,
                              "destinationId": p.destination_id,
                              "occupancyRate": p.occupancy_rate} for p in high],
    }


def destination_popularity(properties: list[Property]) -> dict:
    grouped: dict[str, list[Property]] = defaultdict(list)
    for p in properties:
        grouped[p.destination_id].append(p)
    rows = []
    for dest in DESTINATIONS:
        props = grouped.get(dest["id"], [])
        avg_price = (round(sum(p.price_per_night_inr for p in props) / len(props))
                     if props else 0)
        avg_rating = (round(sum(p.rating for p in props) / len(props), 2)
                      if props else 0.0)
        total_reviews = sum(p.review_count for p in props)
        # Blend curated destination popularity with observed property signals.
        prop_pop = (sum(p.popularity for p in props) / len(props)) if props else 0
        score = round(0.6 * dest["popularity"] + 0.4 * prop_pop, 2)
        rows.append({
            "destinationId": dest["id"], "name": dest["name"],
            "state": dest["state"], "popularityScore": score,
            "properties": len(props), "averagePricePerNightInr": avg_price,
            "averageRating": avg_rating, "totalReviews": total_reviews,
        })
    rows.sort(key=lambda r: -r["popularityScore"])
    for i, row in enumerate(rows, start=1):
        row["rank"] = i
    return {"destinations": rows}
