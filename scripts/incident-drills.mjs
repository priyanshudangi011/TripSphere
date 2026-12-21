import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';

const project = process.argv[2] ?? 'tripsphere-handbook';
if (project !== 'tripsphere-handbook') throw new Error('These drills require the isolated tripsphere-handbook project');
const api = 'http://127.0.0.1:4100/api/v1';
const password = process.env.EVALUATOR_PASSWORD ?? 'Demo@1234';
const now = new Date();
const future = (n) => new Date(now.getTime() + n * 86400000).toISOString().slice(0, 10);

function compose(...args) {
  return execFileSync('docker', ['compose', '-p', project, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}
function sql(statement) {
  return execFileSync('docker', [
    'compose', '-p', project, 'exec', '-T', 'postgres', 'psql',
    '-U', 'tripsphere', '-d', 'tripsphere', '-v', 'ON_ERROR_STOP=1',
  ], { input: statement, encoding: 'utf8' });
}
async function call(path, { token, body, method, key } = {}) {
  const response = await fetch(api + path, {
    method: method ?? (body ? 'POST' : 'GET'), body: body ? JSON.stringify(body) : undefined,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: 'Bearer ' + token } : {}),
      ...(key ? { 'idempotency-key': key } : {}),
    },
    signal: AbortSignal.timeout(8000),
  });
  return { status: response.status, ...(await response.json()) };
}
async function login(role) {
  const result = await call('/auth/login', { body: { email: role + '@tripsphere.demo', password } });
  assert.equal(result.status, 200);
  return result.data.accessToken;
}
function stay(n) {
  return {
    propertyId: 'prop-01', roomTypeId: 'rt-prop-01-deluxe',
    checkIn: future(n), checkOut: future(n + 1), guests: 2, rooms: 1,
  };
}
async function eventually(check) {
  for (let attempt = 0; attempt < 24; attempt++) {
    try { if (await check()) return; } catch { /* service may still be starting */ }
    await wait(1000);
  }
  throw new Error('Timed out waiting for the TripSphere service to recover');
}

const traveler = await login('traveler');
const manager = await login('manager');
const admin = await login('admin');
const stale = stay(101);
const inventory = async (available) => call('/manager/inventory', {
  token: manager, method: 'PATCH',
  body: { propertyId: stale.propertyId, roomTypeId: stale.roomTypeId, date: stale.checkIn, available },
});
const existing = (await call(`/properties/prop-01/availability?checkIn=${stale.checkIn}&checkOut=${stale.checkOut}`))
  .data.roomTypes.find((room) => room.roomTypeId === stale.roomTypeId).minAvailable;
try {
  assert.equal((await inventory(1)).status, 200);
  assert.equal((await call('/quotes', { body: stale })).data.available, true);
  assert.equal((await inventory(0)).status, 200);
  const rejected = await call('/holds', { token: traveler, body: stale });
  assert.equal(rejected.error.code, 'SOLD_OUT');
  console.log('Stale inventory: available quote became stale after the manager update. Hold returned 409 SOLD_OUT.');
} finally {
  await inventory(existing);
}

const outage = stay(102);
const retryKey = randomUUID();
try {
  compose('stop', 'pricing');
  const unavailable = await call('/holds', { token: traveler, body: outage, key: retryKey });
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.error.code, 'SERVICE_UNAVAILABLE');
  console.log('Pricing outage: unavailable provider returned 503 without recording a hold.');
} finally {
  compose('start', 'pricing');
}
await eventually(async () => (await call('/quotes', { body: outage })).status === 200);
const held = await call('/holds', { token: traveler, body: outage, key: retryKey });
assert.equal(held.status, 201);
console.log('Pricing recovery: the original idempotency key created a hold after the service recovered.');

const reservationId = await (async () => {
  try {
    compose('stop', 'worker');
    const reservation = await call('/reservations', {
      token: traveler, body: {
        holdId: held.data.id, guest: { name: 'Incident Drill', email: 'drill@example.invalid', phone: '+91 98765 43210' },
      },
    });
    assert.equal(reservation.status, 201);
    const id = reservation.data.id;
    const payment = await call('/payments', { token: traveler, body: { reservationId: id, simulate: 'success' } });
    assert.equal(payment.data.reservation.status, 'CONFIRMED');
    const jobs = await call('/admin/jobs', { token: admin });
    assert(jobs.data.outbox.some((event) => event.payload.reservationId === id && event.status === 'PENDING'));
    console.log('Worker interruption: payment confirmed and the notification event remained pending in PostgreSQL.');
    return id;
  } finally {
    compose('start', 'worker');
  }
})();
const notifications = async () => (await call('/notifications', { token: traveler })).data
  .filter((item) => item.title === 'Reservation confirmed' && item.body.includes(reservationId));
await eventually(async () => (await notifications()).length === 1);
await call('/admin/jobs/process-outbox', { token: admin, body: {} });
assert.equal((await notifications()).length, 1);
console.log('Worker recovery: pending confirmation delivered once, including after manual outbox replay.');

assert.match(reservationId, /^res_[a-f0-9]+$/);
try {
  sql(`CREATE FUNCTION tripsphere_reject_drill_cancellation() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW.collection = 'reservations' AND NEW.key = '${reservationId}' AND NEW.value->>'status' = 'CANCELLED'
      THEN RAISE EXCEPTION 'TripSphere cancellation drill';
      END IF;
      RETURN NEW;
    END $$;
    CREATE TRIGGER tripsphere_drill_cancellation BEFORE UPDATE ON booking_runtime_records
      FOR EACH ROW EXECUTE FUNCTION tripsphere_reject_drill_cancellation();`);
  const failed = await call(`/reservations/${reservationId}/cancel`, { token: traveler, body: {} });
  assert.equal(failed.status, 503);
  const snapshot = await call(`/reservations/${reservationId}`, { token: traveler });
  assert.equal(snapshot.data.status, 'CONFIRMED');
  assert.equal(snapshot.data.refunds.length, 0);
  console.log('Cancellation write failure: HTTP 503 and transaction rollback preserved the confirmed reservation and zero refunds.');
} finally {
  sql('DROP TRIGGER IF EXISTS tripsphere_drill_cancellation ON booking_runtime_records; DROP FUNCTION IF EXISTS tripsphere_reject_drill_cancellation();');
}
const cancelled = await call(`/reservations/${reservationId}/cancel`, { token: traveler, body: {} });
assert.equal(cancelled.data.reservation.status, 'CANCELLED');
assert.equal(cancelled.data.reservation.refunds.length, 1);
console.log('Cancellation recovery: retry committed the cancellation and exactly one sandbox refund.');
