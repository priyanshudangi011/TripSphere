CREATE TABLE "booking_runtime_records" (
    "collection" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    PRIMARY KEY ("collection", "key")
);

CREATE TABLE "booking_room_assignments" (
    "bookingKey" TEXT NOT NULL,
    "roomTypeId" TEXT NOT NULL,
    "roomNumber" INTEGER NOT NULL CHECK ("roomNumber" > 0),
    "checkIn" DATE NOT NULL,
    "checkOut" DATE NOT NULL CHECK ("checkOut" > "checkIn"),
    PRIMARY KEY ("bookingKey", "roomNumber"),
    EXCLUDE USING gist (
        "roomTypeId" WITH =,
        "roomNumber" WITH =,
        daterange("checkIn", "checkOut", '[)') WITH &&
    )
);
