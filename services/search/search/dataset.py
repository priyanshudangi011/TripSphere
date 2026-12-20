"""Embedded synthetic dataset: 12 destinations, 40 properties (prop-01..40).

Consistent with CONTRACT.md destination ids/names. All data is synthetic and
READ-ONLY: this service never mutates booking inventory; availability figures
are a read model / payload-provided, and holds/reservations belong to the
booking API. Prices are integer INR per night (no float money).
"""
from __future__ import annotations

from dataclasses import dataclass

DESTINATIONS: tuple[dict, ...] = (
    {"id": "dest-goa", "name": "Goa", "state": "Goa", "popularity": 96},
    {"id": "dest-jaipur", "name": "Jaipur", "state": "Rajasthan", "popularity": 88},
    {"id": "dest-udaipur", "name": "Udaipur", "state": "Rajasthan", "popularity": 82},
    {"id": "dest-manali", "name": "Manali", "state": "Himachal Pradesh", "popularity": 85},
    {"id": "dest-kerala", "name": "Kochi (Kerala)", "state": "Kerala", "popularity": 80},
    {"id": "dest-mumbai", "name": "Mumbai", "state": "Maharashtra", "popularity": 90},
    {"id": "dest-delhi", "name": "New Delhi", "state": "Delhi", "popularity": 87},
    {"id": "dest-bengaluru", "name": "Bengaluru", "state": "Karnataka", "popularity": 84},
    {"id": "dest-varanasi", "name": "Varanasi", "state": "Uttar Pradesh", "popularity": 74},
    {"id": "dest-rishikesh", "name": "Rishikesh", "state": "Uttarakhand", "popularity": 78},
    {"id": "dest-pondicherry", "name": "Pondicherry", "state": "Puducherry", "popularity": 76},
    {"id": "dest-andaman", "name": "Port Blair (Andaman)", "state": "Andaman & Nicobar", "popularity": 79},
)

# (name, type, stars, rating_x10, reviews, price_inr, amenities, max_guests,
#  total_rooms, available_rooms, popularity)
_ROWS: dict[str, list[tuple]] = {
    "dest-goa": [
        ("Azure Palms Resort", "resort", 5, 46, 1820, 8500, ("pool", "wifi", "beach_access", "spa", "restaurant", "gym"), 4, 60, 18, 95),
        ("Baga Beach Inn", "hotel", 3, 41, 640, 3200, ("wifi", "restaurant", "parking"), 3, 30, 9, 78),
        ("Casa Verde Homestay", "homestay", 3, 47, 210, 2100, ("wifi", "breakfast", "garden"), 2, 8, 3, 70),
        ("North Goa Suites", "apartment", 4, 43, 455, 4800, ("pool", "wifi", "kitchen", "parking"), 5, 24, 0, 74),
    ],
    "dest-jaipur": [
        ("Pink City Palace Hotel", "hotel", 5, 45, 1310, 7200, ("pool", "wifi", "spa", "restaurant", "gym"), 4, 80, 26, 89),
        ("Heritage Haveli Stay", "heritage", 4, 46, 890, 4500, ("wifi", "breakfast", "garden", "restaurant"), 3, 18, 5, 85),
        ("Jaipur Budget Lodge", "hotel", 2, 38, 320, 1400, ("wifi", "parking"), 2, 40, 22, 60),
        ("Aravali View Residency", "apartment", 4, 42, 510, 3900, ("wifi", "kitchen", "gym", "parking"), 6, 32, 11, 72),
    ],
    "dest-udaipur": [
        ("Lake Pichola Grand", "hotel", 5, 48, 990, 9800, ("pool", "wifi", "spa", "restaurant", "lake_view"), 4, 50, 7, 91),
        ("Old City Courtyard", "heritage", 3, 44, 430, 2600, ("wifi", "breakfast", "garden"), 3, 14, 6, 76),
        ("Udaipur Family Suites", "apartment", 3, 40, 265, 3000, ("wifi", "kitchen", "parking"), 6, 20, 13, 66),
    ],
    "dest-manali": [
        ("Himalayan Cedar Resort", "resort", 4, 45, 760, 5600, ("wifi", "restaurant", "garden", "parking", "mountain_view"), 4, 36, 10, 86),
        ("Old Manali Backpacker Hostel", "hostel", 2, 42, 540, 800, ("wifi", "cafe"), 2, 24, 15, 68),
        ("Snowpeak Cottages", "cottage", 3, 47, 380, 3400, ("wifi", "breakfast", "garden", "mountain_view"), 4, 12, 2, 82),
        ("Beas Riverside Hotel", "hotel", 3, 40, 295, 2800, ("wifi", "restaurant", "parking"), 3, 28, 17, 64),
    ],
    "dest-kerala": [
        ("Kochi Harbour Hotel", "hotel", 4, 44, 620, 4200, ("pool", "wifi", "restaurant", "gym"), 3, 55, 20, 80),
        ("Backwater Breeze Homestay", "homestay", 3, 48, 340, 2300, ("wifi", "breakfast", "garden"), 4, 9, 4, 83),
        ("Fort Kochi Heritage Inn", "heritage", 3, 43, 410, 2900, ("wifi", "cafe", "garden"), 2, 16, 8, 75),
    ],
    "dest-mumbai": [
        ("Marine Drive Grand", "hotel", 5, 46, 2100, 12500, ("pool", "wifi", "spa", "restaurant", "gym", "sea_view"), 3, 120, 31, 93),
        ("Bandra Boutique Stay", "hotel", 4, 44, 780, 6800, ("wifi", "restaurant", "gym"), 2, 42, 9, 84),
        ("Andheri Transit Lodge", "hotel", 3, 39, 460, 3100, ("wifi", "parking", "restaurant"), 3, 48, 25, 67),
        ("Powai Lake Residency", "apartment", 4, 42, 530, 5200, ("pool", "wifi", "kitchen", "gym", "parking"), 5, 38, 14, 73),
    ],
    "dest-delhi": [
        ("Connaught Crown Hotel", "hotel", 5, 45, 1650, 8900, ("pool", "wifi", "spa", "restaurant", "gym"), 3, 95, 28, 90),
        ("Karol Bagh Comfort Inn", "hotel", 3, 40, 720, 2400, ("wifi", "restaurant", "parking"), 3, 44, 19, 69),
        ("Hauz Khas Village Suites", "apartment", 4, 43, 390, 4600, ("wifi", "kitchen", "gym"), 4, 22, 6, 77),
        ("Old Delhi Heritage Haveli", "heritage", 3, 44, 505, 2700, ("wifi", "breakfast", "garden"), 3, 15, 5, 78),
    ],
    "dest-bengaluru": [
        ("MG Road Business Hotel", "hotel", 4, 44, 980, 5400, ("wifi", "restaurant", "gym", "parking"), 2, 70, 24, 85),
        ("Indiranagar Loft Stays", "apartment", 4, 45, 610, 4100, ("wifi", "kitchen", "gym"), 4, 26, 8, 81),
        ("Whitefield Tech Park Inn", "hotel", 3, 41, 840, 3300, ("wifi", "restaurant", "parking", "gym"), 2, 60, 33, 71),
    ],
    "dest-varanasi": [
        ("Ganga Ghat Heritage Hotel", "heritage", 4, 45, 560, 3800, ("wifi", "restaurant", "garden", "river_view"), 3, 25, 7, 82),
        ("Assi Ghat Guest House", "homestay", 2, 42, 310, 1200, ("wifi", "breakfast"), 2, 10, 6, 65),
        ("Varanasi City Centre Hotel", "hotel", 3, 40, 425, 2200, ("wifi", "restaurant", "parking"), 4, 34, 18, 63),
    ],
    "dest-rishikesh": [
        ("Ganga Beach Camp Resort", "resort", 4, 46, 690, 4700, ("wifi", "restaurant", "garden", "river_view", "yoga"), 4, 30, 9, 87),
        ("Tapovan Yoga Hostel", "hostel", 2, 44, 480, 900, ("wifi", "cafe", "yoga"), 2, 20, 12, 72),
        ("Laxman Jhula View Inn", "hotel", 3, 41, 350, 1900, ("wifi", "cafe", "river_view"), 3, 18, 10, 68),
    ],
    "dest-pondicherry": [
        ("French Quarter Villa", "heritage", 4, 47, 520, 5100, ("pool", "wifi", "breakfast", "garden"), 4, 12, 3, 84),
        ("Promenade Beach Hotel", "hotel", 3, 42, 610, 3300, ("wifi", "restaurant", "sea_view"), 3, 36, 14, 76),
        ("Auroville Garden Homestay", "homestay", 3, 46, 280, 1700, ("wifi", "breakfast", "garden", "yoga"), 2, 8, 5, 74),
    ],
    "dest-andaman": [
        ("Port Blair Coral Resort", "resort", 4, 45, 470, 6400, ("pool", "wifi", "restaurant", "beach_access", "spa"), 4, 40, 11, 86),
        ("Havelock Ferry Point Inn", "hotel", 3, 43, 330, 2900, ("wifi", "restaurant", "garden"), 3, 19, 4, 73),
    ],
}

CANCELLATION_POLICIES = ("free", "moderate", "strict")


@dataclass(frozen=True)
class Property:
    id: str
    name: str
    destination_id: str
    destination_name: str
    type: str
    stars: int
    rating: float            # 0..5 display score, not money
    review_count: int
    price_per_night_inr: int  # integer INR, money-safe
    amenities: tuple[str, ...]
    max_guests: int
    total_rooms: int
    available_rooms: int
    popularity: int          # 0..100
    cancellation_policy: str

    @property
    def occupancy_rate(self) -> float:
        if self.total_rooms <= 0:
            return 0.0
        return round(1 - self.available_rooms / self.total_rooms, 4)

    def to_dict(self) -> dict:
        return {
            "id": self.id, "name": self.name,
            "destinationId": self.destination_id,
            "destinationName": self.destination_name,
            "type": self.type, "stars": self.stars, "rating": self.rating,
            "reviewCount": self.review_count,
            "pricePerNightInr": self.price_per_night_inr,
            "amenities": list(self.amenities), "maxGuests": self.max_guests,
            "totalRooms": self.total_rooms,
            "availableRooms": self.available_rooms,
            "occupancyRate": self.occupancy_rate,
            "popularity": self.popularity,
            "cancellationPolicy": self.cancellation_policy,
        }


def _build() -> tuple[Property, ...]:
    props: list[Property] = []
    n = 0
    dest_name = {d["id"]: d["name"] for d in DESTINATIONS}
    for dest_id, rows in _ROWS.items():
        for (name, typ, stars, rating_x10, reviews, price, amenities,
             max_guests, total, available, popularity) in rows:
            n += 1
            props.append(Property(
                id=f"prop-{n:02d}", name=name, destination_id=dest_id,
                destination_name=dest_name[dest_id], type=typ, stars=stars,
                rating=rating_x10 / 10, review_count=reviews,
                price_per_night_inr=price, amenities=tuple(amenities),
                max_guests=max_guests, total_rooms=total,
                available_rooms=available, popularity=popularity,
                cancellation_policy=CANCELLATION_POLICIES[n % 3]))
    assert n == 40, n
    return tuple(props)


PROPERTIES: tuple[Property, ...] = _build()
