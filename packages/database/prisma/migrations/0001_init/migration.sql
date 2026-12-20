-- TripSphere 0001_init (hand-written). Half-open nights [checkIn, checkOut).
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE TYPE "RoleName" AS ENUM ('TRAVELER', 'PROPERTY_MANAGER', 'SUPPORT_AGENT', 'PLATFORM_ADMIN');
CREATE TYPE "HoldStatus" AS ENUM ('ACTIVE', 'CONSUMED', 'EXPIRED', 'RELEASED');
CREATE TYPE "ReservationStatus" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'PAYMENT_FAILED', 'EXPIRED');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED');
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');
CREATE TYPE "ApprovalStatus" AS ENUM ('APPROVED', 'PENDING', 'REJECTED');
CREATE TYPE "CaseStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSED', 'FAILED');
CREATE TABLE "organizations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "roles" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" "RoleName" NOT NULL
);
CREATE TABLE "users" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "passwordHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "user_roles" (
  "userId" TEXT NOT NULL,
  "roleId" TEXT NOT NULL,
  PRIMARY KEY ("userId", "roleId")
);
CREATE TABLE "sessions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "familyId" TEXT NOT NULL,
  "refreshTokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "destinations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "country" TEXT NOT NULL DEFAULT 'India',
  "description" TEXT NOT NULL DEFAULT '',
  "imageUrl" TEXT
);
CREATE TABLE "properties" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "organizationId" TEXT,
  "destinationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "stars" INTEGER NOT NULL,
  "rating" NUMERIC(3,2) NOT NULL,
  "reviewCount" INTEGER NOT NULL DEFAULT 0,
  "address" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "freeCancellation" BOOLEAN NOT NULL DEFAULT true,
  "approvalStatus" "ApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "amenities" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "label" TEXT NOT NULL
);
CREATE TABLE "property_amenities" (
  "propertyId" TEXT NOT NULL,
  "amenityId" TEXT NOT NULL,
  PRIMARY KEY ("propertyId", "amenityId")
);
CREATE TABLE "property_images" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "staff_memberships" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "staffRole" TEXT NOT NULL DEFAULT 'PROPERTY_MANAGER'
);
CREATE TABLE "room_types" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "maxGuests" INTEGER NOT NULL,
  "bedType" TEXT NOT NULL,
  "sizeSqm" INTEGER NOT NULL,
  "baseRate" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "totalRooms" INTEGER NOT NULL
);
CREATE TABLE "physical_rooms" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomTypeId" TEXT NOT NULL,
  "roomNumber" TEXT NOT NULL
);
CREATE TABLE "physical_room_allocations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "physicalRoomId" TEXT NOT NULL,
  "reservationId" TEXT,
  "holdId" TEXT,
  "checkIn" DATE NOT NULL,
  "checkOut" DATE NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "date_inventory" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "roomTypeId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "total" INTEGER NOT NULL,
  "held" INTEGER NOT NULL DEFAULT 0,
  "booked" INTEGER NOT NULL DEFAULT 0,
  "rate" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "version" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "rate_plans" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "propertyId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "multiplier" NUMERIC(6,4) NOT NULL DEFAULT 1,
  "refundable" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "seasonal_rules" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "ratePlanId" TEXT,
  "name" TEXT NOT NULL,
  "startMonth" INTEGER NOT NULL,
  "endMonth" INTEGER NOT NULL,
  "multiplier" NUMERIC(6,4) NOT NULL
);
CREATE TABLE "promotions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "code" TEXT NOT NULL,
  "percentOff" INTEGER NOT NULL,
  "capAmount" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "active" BOOLEAN NOT NULL DEFAULT true
);
CREATE TABLE "cancellation_policies" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "freeUntilDays" INTEGER NOT NULL DEFAULT 7,
  "tiers" JSONB NOT NULL
);
CREATE TABLE "holds" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "roomTypeId" TEXT NOT NULL,
  "checkIn" DATE NOT NULL,
  "checkOut" DATE NOT NULL,
  "guests" INTEGER NOT NULL,
  "rooms" INTEGER NOT NULL,
  "status" "HoldStatus" NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "quote" JSONB NOT NULL,
  "totalAmount" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "hold_nights" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "holdId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "rooms" INTEGER NOT NULL
);
CREATE TABLE "guests" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL
);
CREATE TABLE "reservations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reference" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "holdId" TEXT,
  "guestId" TEXT,
  "propertyId" TEXT NOT NULL,
  "roomTypeId" TEXT NOT NULL,
  "cancellationPolicyId" TEXT,
  "checkIn" DATE NOT NULL,
  "checkOut" DATE NOT NULL,
  "guests" INTEGER NOT NULL,
  "rooms" INTEGER NOT NULL,
  "status" "ReservationStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
  "quote" JSONB NOT NULL,
  "totalAmount" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "paymentDeadline" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "reservation_nights" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reservationId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "rooms" INTEGER NOT NULL,
  "rate" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR'
);
CREATE TABLE "payment_attempts" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reservationId" TEXT NOT NULL,
  "providerRef" TEXT NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'sandbox_card',
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "amount" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "webhook_events" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "eventId" TEXT NOT NULL,
  "providerRef" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "cancellations" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reservationId" TEXT NOT NULL,
  "feePercent" INTEGER NOT NULL,
  "feeAmount" NUMERIC(12,2) NOT NULL,
  "refundAmount" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "cancelledById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "refunds" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reservationId" TEXT NOT NULL,
  "paymentId" TEXT,
  "amount" NUMERIC(12,2) NOT NULL,
  "currency" CHAR(3) NOT NULL DEFAULT 'INR',
  "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "itineraries" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT 'My trips',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "itinerary_items" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "itineraryId" TEXT NOT NULL,
  "reservationId" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE "wishlists" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL
);
CREATE TABLE "wishlist_items" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "wishlistId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL
);
CREATE TABLE "reviews" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "propertyId" TEXT NOT NULL,
  "reservationId" TEXT,
  "rating" INTEGER NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "body" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "support_cases" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "reservationId" TEXT,
  "assigneeId" TEXT,
  "subject" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
  "status" "CaseStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "notifications" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "userId" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "read" BOOLEAN NOT NULL DEFAULT false,
  "sourceEventId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "audit_logs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "entity" TEXT NOT NULL,
  "entityId" TEXT NOT NULL,
  "metadata" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "idempotency_keys" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "scope" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "responseStatus" INTEGER NOT NULL,
  "responseBody" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "outbox_events" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "type" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastError" TEXT,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "job_executions" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "detail" TEXT NOT NULL DEFAULT '',
  "outboxEventId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "roles_name_key" ON "roles" ("name");
CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "sessions_refreshTokenHash_key" ON "sessions" ("refreshTokenHash");
CREATE INDEX "sessions_userId_familyId_idx" ON "sessions" ("userId", "familyId");
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "properties_destinationId_approvalStatus_idx" ON "properties" ("destinationId", "approvalStatus");
ALTER TABLE "properties" ADD CONSTRAINT "properties_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "properties" ADD CONSTRAINT "properties_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "destinations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "amenities_code_key" ON "amenities" ("code");
ALTER TABLE "property_amenities" ADD CONSTRAINT "property_amenities_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "property_amenities" ADD CONSTRAINT "property_amenities_amenityId_fkey" FOREIGN KEY ("amenityId") REFERENCES "amenities" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "property_images_propertyId_sortOrder_idx" ON "property_images" ("propertyId", "sortOrder");
ALTER TABLE "property_images" ADD CONSTRAINT "property_images_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "staff_memberships_userId_propertyId_key" ON "staff_memberships" ("userId", "propertyId");
ALTER TABLE "staff_memberships" ADD CONSTRAINT "staff_memberships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "staff_memberships" ADD CONSTRAINT "staff_memberships_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "room_types_propertyId_kind_key" ON "room_types" ("propertyId", "kind");
ALTER TABLE "room_types" ADD CONSTRAINT "room_types_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "physical_rooms_roomTypeId_roomNumber_key" ON "physical_rooms" ("roomTypeId", "roomNumber");
ALTER TABLE "physical_rooms" ADD CONSTRAINT "physical_rooms_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "room_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "physical_room_allocations_physicalRoomId_checkIn_checkOut_idx" ON "physical_room_allocations" ("physicalRoomId", "checkIn", "checkOut");
ALTER TABLE "physical_room_allocations" ADD CONSTRAINT "physical_room_allocations_physicalRoomId_fkey" FOREIGN KEY ("physicalRoomId") REFERENCES "physical_rooms" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "physical_room_allocations" ADD CONSTRAINT "physical_room_allocations_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "physical_room_allocations" ADD CONSTRAINT "physical_room_allocations_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "holds" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "date_inventory_roomTypeId_date_key" ON "date_inventory" ("roomTypeId", "date");
CREATE INDEX "date_inventory_date_idx" ON "date_inventory" ("date");
ALTER TABLE "date_inventory" ADD CONSTRAINT "date_inventory_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "room_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "rate_plans" ADD CONSTRAINT "rate_plans_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "seasonal_rules" ADD CONSTRAINT "seasonal_rules_ratePlanId_fkey" FOREIGN KEY ("ratePlanId") REFERENCES "rate_plans" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "promotions_code_key" ON "promotions" ("code");
CREATE UNIQUE INDEX "cancellation_policies_name_key" ON "cancellation_policies" ("name");
CREATE INDEX "holds_status_expiresAt_idx" ON "holds" ("status", "expiresAt");
ALTER TABLE "holds" ADD CONSTRAINT "holds_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "holds" ADD CONSTRAINT "holds_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "holds" ADD CONSTRAINT "holds_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "room_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "hold_nights_holdId_date_key" ON "hold_nights" ("holdId", "date");
ALTER TABLE "hold_nights" ADD CONSTRAINT "hold_nights_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "holds" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "guests_email_idx" ON "guests" ("email");
CREATE UNIQUE INDEX "reservations_reference_key" ON "reservations" ("reference");
CREATE UNIQUE INDEX "reservations_holdId_key" ON "reservations" ("holdId");
CREATE INDEX "reservations_userId_status_idx" ON "reservations" ("userId", "status");
CREATE INDEX "reservations_propertyId_checkIn_idx" ON "reservations" ("propertyId", "checkIn");
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_holdId_fkey" FOREIGN KEY ("holdId") REFERENCES "holds" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "guests" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_roomTypeId_fkey" FOREIGN KEY ("roomTypeId") REFERENCES "room_types" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_cancellationPolicyId_fkey" FOREIGN KEY ("cancellationPolicyId") REFERENCES "cancellation_policies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "reservation_nights_reservationId_date_key" ON "reservation_nights" ("reservationId", "date");
ALTER TABLE "reservation_nights" ADD CONSTRAINT "reservation_nights_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "payment_attempts_providerRef_key" ON "payment_attempts" ("providerRef");
CREATE INDEX "payment_attempts_reservationId_status_idx" ON "payment_attempts" ("reservationId", "status");
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "webhook_events_eventId_key" ON "webhook_events" ("eventId");
CREATE UNIQUE INDEX "cancellations_reservationId_key" ON "cancellations" ("reservationId");
ALTER TABLE "cancellations" ADD CONSTRAINT "cancellations_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "refunds_reservationId_status_idx" ON "refunds" ("reservationId", "status");
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payment_attempts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "itineraries" ADD CONSTRAINT "itineraries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "itinerary_items_itineraryId_reservationId_key" ON "itinerary_items" ("itineraryId", "reservationId");
ALTER TABLE "itinerary_items" ADD CONSTRAINT "itinerary_items_itineraryId_fkey" FOREIGN KEY ("itineraryId") REFERENCES "itineraries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "itinerary_items" ADD CONSTRAINT "itinerary_items_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "wishlists_userId_key" ON "wishlists" ("userId");
ALTER TABLE "wishlists" ADD CONSTRAINT "wishlists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "wishlist_items_wishlistId_propertyId_key" ON "wishlist_items" ("wishlistId", "propertyId");
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_wishlistId_fkey" FOREIGN KEY ("wishlistId") REFERENCES "wishlists" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "reviews_reservationId_key" ON "reviews" ("reservationId");
CREATE INDEX "reviews_propertyId_rating_idx" ON "reviews" ("propertyId", "rating");
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "properties" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "support_cases_status_priority_idx" ON "support_cases" ("status", "priority");
ALTER TABLE "support_cases" ADD CONSTRAINT "support_cases_reservationId_fkey" FOREIGN KEY ("reservationId") REFERENCES "reservations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "support_cases" ADD CONSTRAINT "support_cases_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "notifications_sourceEventId_key" ON "notifications" ("sourceEventId");
CREATE INDEX "notifications_userId_read_idx" ON "notifications" ("userId", "read");
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "audit_logs_entity_entityId_idx" ON "audit_logs" ("entity", "entityId");
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs" ("createdAt");
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "idempotency_keys_scope_key_key" ON "idempotency_keys" ("scope", "key");
CREATE INDEX "outbox_events_status_nextAttemptAt_idx" ON "outbox_events" ("status", "nextAttemptAt");
CREATE INDEX "job_executions_name_createdAt_idx" ON "job_executions" ("name", "createdAt");

-- Pooled capacity can never go negative or be oversold at the DB layer.
ALTER TABLE "date_inventory" ADD CONSTRAINT "date_inventory_capacity_check"
  CHECK ("total" >= 0 AND "held" >= 0 AND "booked" >= 0 AND "held" + "booked" <= "total");
ALTER TABLE "holds" ADD CONSTRAINT "holds_dates_check" CHECK ("checkOut" > "checkIn");
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_dates_check" CHECK ("checkOut" > "checkIn");
ALTER TABLE "physical_room_allocations" ADD CONSTRAINT "allocations_dates_check" CHECK ("checkOut" > "checkIn");
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_rating_check" CHECK ("rating" BETWEEN 1 AND 5);

-- Capstone defense-in-depth: one physical room, no overlapping active
-- allocations. daterange '[)' is half-open, so a checkout day can be the
-- next guest's check-in day. Requires btree_gist (created above).
ALTER TABLE "physical_room_allocations"
  ADD CONSTRAINT "physical_room_no_overlap"
  EXCLUDE USING gist (
    "physicalRoomId" WITH =,
    daterange("checkIn", "checkOut", '[)') WITH &&
  )
  WHERE ("status" IN ('ACTIVE', 'CONFIRMED', 'CHECKED_IN'));

