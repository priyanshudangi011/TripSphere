# TripSphere evaluator demonstration

Open the [verified temporary HTTPS homepage](https://seasons-containing-conservation-katie.trycloudflare.com/). For a reproducible local session, run the Compose stack and open http://localhost:3100. Use the private evaluator credential shared separately with the four synthetic roles when demonstrating the public site.

1. **Traveler.** Search Goa, set dates and compare stays. Open a property, select a room, enter guest details and apply TRIP10. Create a server hold and point out the price snapshot and expiry. Attempt a failed sandbox payment, then retry successfully. Open the itinerary and cancel the booking. Verify the settlement in the booking record.
2. **Property manager.** Open the occupancy and revenue dashboard. Pick a property, room type and date in the inventory calendar. Update the nightly rate and reload to confirm the server saved it.
3. **Booking support.** Look up an existing reference. Show masked email and phone. Create a support case and verify that it appears after reload.
4. **Platform administrator.** Show user roles, partner approvals, integration configuration, the PostgreSQL outbox and the sandbox email inbox. A traveler account receives HTTP 403 from the administrator API.

For the capstone explanation, use the [test and outage evidence](TEST_RESULTS.md). Describe how a database transaction preserves the physical room assignment from hold through reservation, why adjacent dates are allowed, and how late payments leave one refund. Explain which integrations are synthetic before demonstrating them.
