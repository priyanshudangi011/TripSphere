# @tripsphere/shared

Shared TypeScript types, zod schemas, and pure logic used by the TripSphere
API (and importable by web/services): half-open night math
(`nightsBetween`, `overlapsHalfOpen`), integer-paise money helpers, pricing
v1 (`computeQuote`: weekend +15%, seasonal Dec/Jan +25% / Apr–Jun +10%,
occupancy >70% +12%, extra guest +₹800/night, TRIP10 10% capped ₹3,000,
GST 12%, service fee 5%), cancellation tiers (`cancellationCalc`), and
hold/reservation/payment/refund state machines with
`assertTransition` invalid-transition rejection.

```bash
npm install && npm run build   # emits dist/ (CommonJS + .d.ts)
npm run typecheck
```
