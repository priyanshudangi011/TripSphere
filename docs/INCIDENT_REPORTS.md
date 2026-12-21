# TripSphere incident simulation

Run the active local interruption drills only in the isolated Compose project `tripsphere-handbook`. The script checks this name before interrupting services. See [captured output](evidence/incident-drills.txt) and [PostgreSQL regression tests](../apps/api/tests/postgres.test.ts).

| Incident | Trigger and root cause | Verified recovery and regression |
| --- | --- | --- |
| Double booking | Ten simultaneous requests targeted two nights with capacity of one. Per-process locks alone would allow races across replicas. | One accepted and nine HTTP 409 responses across two instances. PostgreSQL rejected an explicit overlapping physical assignment and accepted an adjacent stay. |
| Stale inventory | A traveler received an available quote before a manager removed the last room. A quote has no inventory lock after its transaction ends. | The new hold rechecked availability and returned HTTP 409 `SOLD_OUT`. The original inventory value was restored after the drill. |
| Payment mismatch | A signed callback amount differed from the stored reservation price. | HTTP 409 returned and the reservation did not confirm. A late verified success after expiry created one compensation refund across concurrent duplicate callbacks. |
| Cancellation failure | A scoped PostgreSQL trigger interrupted the cancellation write for one synthetic reservation. | HTTP 503 returned. The confirmed booking and zero refunds persisted after rollback. Removing the trigger and retrying recorded the cancellation and exactly one refund. |
| Provider outage | The standalone pricing container was stopped. | The hold returned HTTP 503. After restart, the same idempotency key succeeded, demonstrating the failed response had not consumed the retry key. |
| Worker interruption | The worker container was stopped before sandbox payment confirmed. | The notification event persisted pending in PostgreSQL. After restart the notification was delivered once. Manual processing replay did not duplicate it. |
