# TripSphere Shared Contract (coordinator-defined, all builders follow exactly)

Ports: web 3100, api 4100, pricing 5401, search 5402, postgres 5433, redis 6380.
API base: http://localhost:4100/api/v1  (env NEXT_PUBLIC_API_URL overrides)
Response envelope: { success:true, data, meta?{requestId,page,total} } | { success:false, error:{code,message}, meta:{requestId} }
Header x-request-id echoed. Idempotency-Key header on POST holds/reservations/payments/cancel/refund.

Demo accounts (password Demo@1234 for all, synthetic):
- traveler@tripsphere.demo  role TRAVELER  name Aarav Mehta
- manager@tripsphere.demo   role PROPERTY_MANAGER name Meera Kapoor (assigned properties prop-01..prop-08)
- support@tripsphere.demo   role SUPPORT_AGENT name Rohan Shah
- admin@tripsphere.demo     role PLATFORM_ADMIN name Priya Nair

Destinations (12): dest-goa Goa, dest-jaipur Jaipur, dest-udaipur Udaipur, dest-manali Manali,
dest-kerala Kochi (Kerala), dest-mumbai Mumbai, dest-delhi New Delhi, dest-bengaluru Bengaluru,
dest-varanasi Varanasi, dest-rishikesh Rishikesh, dest-pondicherry Pondicherry, dest-andaman Port Blair (Andaman)
40 properties prop-01..prop-40 distributed across destinations, synthetic names, INR currency.
Room types per property: rt-<prop>-deluxe / -premium / -suite (subset ok, >=2 each).

Endpoints:
GET /health, GET /ready
POST /auth/login {email,password} -> {accessToken,refreshToken,user}
POST /auth/refresh {refreshToken} (rotating, reuse detection) ; POST /auth/logout ; GET /auth/me
GET /destinations?q=
GET /properties?destination=&checkIn=&checkOut=&guests=&rooms=&minPrice=&maxPrice=&type=&amenities=&stars=&minRating=&cancellation=&sort=price_asc|price_desc|rating|relevance&page=&pageSize=
GET /properties/:id?checkIn=&checkOut=
GET /properties/:id/availability?checkIn=&checkOut=
POST /quotes {propertyId,roomTypeId,checkIn,checkOut,guests,rooms,promoCode?} -> nightly breakdown, taxes, fees, total (INR, paise-safe 2dp strings or numbers with 2dp)
POST /holds (auth TRAVELER) {propertyId,roomTypeId,checkIn,checkOut,guests,rooms} -> hold {id,expiresAt,quote}
POST /reservations (auth) {holdId,guest{name,email,phone}} -> reservation {id,reference,status:PENDING_PAYMENT,...}
POST /payments (auth) {reservationId,method:'sandbox_card',simulate:'success'|'failure'} -> payment; success confirms reservation
POST /payments/webhook {providerRef,eventId,status,amount,currency} signed header x-sandbox-signature (HMAC) dedup by eventId
POST /reservations/:id/cancel (auth owner/support/admin) -> cancellation fee + refund calc
POST /refunds (support/admin) {reservationId} idempotent
GET /reservations/mine ; GET /reservations/:id (owner/manager-assigned/support/admin, masked for support)
GET /itinerary/mine ; POST /wishlist/:propertyId ; GET /wishlist ; GET /notifications
Manager: GET /manager/dashboard ; GET /manager/properties ; GET /manager/inventory?propertyId=&from=&to= ;
PATCH /manager/inventory {propertyId,roomTypeId,date,available?,rate?} ; GET/POST /manager/rate-plans ;
GET /manager/bookings ; POST /manager/bookings/:id/check-in|check-out
Support: GET /support/reservations?q= ; GET /support/cases ; POST /support/cases ; PATCH /support/cases/:id ;
POST /support/reservations/:id/refund-request ; GET /support/audit
Admin: GET /admin/metrics ; GET /admin/users ; PATCH /admin/users/:id/role ; GET /admin/properties ;
PATCH /admin/properties/:id/approval ; GET /admin/audit ; GET /admin/jobs ; GET /admin/integrations

Pricing rules v1: base nightly, weekend +15%, seasonal (Dec/Jan +25%, Apr-Jun +10%), occupancy>70% +12%,
extra guest >2 +₹800/night, promo TRIP10 =10% off capped ₹3000, GST 12% rooms, service fee 5%.
Cancellation: >7d free, 3-7d 25%, 1-3d 50%, <1d 100% of room total (taxes refunded proportionally).
Hold TTL default 600s (env HOLD_TTL_SECONDS).
Half-open nights [checkIn, checkOut). Dates YYYY-MM-DD property-local; timestamps UTC ISO.
