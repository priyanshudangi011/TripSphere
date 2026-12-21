# TripSphere architecture

```mermaid
flowchart LR
    Browser -->|HTTPS or local loopback| Web[Next.js]
    Web -->|Same-origin API proxy| API[Express]
    API -->|Authenticated quote request| Pricing[FastAPI Decimal pricing]
    API -->|Current rates and availability| Search[FastAPI ranking]
    API -->|Prisma transaction| PG[(PostgreSQL)]
    Worker[BullMQ worker] -->|Prisma transaction| PG
    Worker <-->|Wake-up job and retry| Redis[(Redis)]
```

Express owns mutable inventory, reservations, authentication, quotes used for payment, payments and refunds, support cases, and the outbox. Python pricing calculates a nightly snapshot from trusted rate and occupancy inputs. Search ranks a supplied read model. It does not write inventory or source booking decisions. Redis delivers a recurring work signal. PostgreSQL determines which outbox events still require processing.

## Booking data

```mermaid
erDiagram
    ROOM_TYPE ||--o{ DATE_INVENTORY : has
    ROOM_TYPE ||--o{ ROOM_ASSIGNMENT : supplies
    HOLD ||--o{ ROOM_ASSIGNMENT : allocates
    HOLD ||--o| RESERVATION : consumes
    RESERVATION ||--o{ PAYMENT : receives
    PAYMENT ||--o{ REFUND : reconciles
    RESERVATION ||--o{ OUTBOX_EVENT : emits
```

The runtime persists domain records keyed by collection and entity identity in `booking_runtime_records`. It uses the separately indexed `booking_room_assignments` table to enforce non-overlap on each physical slot. The original normalized Prisma schema and initial migration remain in the repository. The application uses the runtime tables from migration `0002_booking_runtime`. The diagram shows application-level relationships among runtime records.

## Booking transaction

1. The API starts a database transaction and takes a PostgreSQL advisory lock shared by all API replicas and workers. It loads the current domain records and expires stale holds and reservations.
2. A hold checks date inventory and requests an authoritative price from the pricing service. The API assigns physical slots in ascending order. A PostgreSQL exclusion constraint compares half-open ranges `[check-in, check-out)` by room type and slot.
3. Reservation creation consumes the hold and retains the same slot assignment. The hold quote becomes the reservation price snapshot. Payment failure retains a payable reservation only until its deadline.
4. A verified success confirms a payable reservation. A success after expiry or cancellation records a compensation refund. Callback and HTTP idempotency state commit with the booking. The API publishes the JSON response after commit.
5. The worker updates outbox execution and in-app notifications in the same persistent transaction. Request-time expiry continues when Redis or the worker is offline.

The advisory lock serializes all runtime business requests. This makes cross-entity writes deterministic for the evaluator dataset and limits throughput as the dataset grows. A larger deployment needs normalized runtime entity storage and narrower locks. The capstone tests use two separate Prisma-backed API instances and exercise the physical-slot constraint directly. India properties use `Asia/Kolkata` for booking-day cutoffs.

## External services

Payments and refunds use synthetic provider references and a signed sandbox callback. Search uses PostgreSQL-backed API payloads for booking and budget recommendations. The search service's standalone synthetic catalog remains for development. The outbox writes notifications and an administrator-only email sandbox inbox in the same transaction. The mock hotel feed applies a revision once and reconciles sellable inventory without invalidating existing allocations. Map coordinates are illustrative. Live geocoding, external email delivery and real hotel-provider accounts remain open.
