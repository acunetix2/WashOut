import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MON_8, MON_9, at, startApi } from './helper.ts';

const api = await startApi();

test('cancel frees the slot; cut-offs apply; no cut-off set means call the provider', async () => {
  const p = await api.addProvider({ cutoff: 175 }), a = await api.customer(), b = await api.customer();
  const first = await api.book(a, p, MON_9);
  assert.equal(first.body.canCancel, true);
  assert.equal((await api.call('POST', `/v1/bookings/${first.body.id}/cancel`, {}, b.token)).status, 404);
  assert.equal((await api.call('POST', `/v1/bookings/${first.body.id}/cancel`, {}, a.token)).body.status, 'cancelled');
  const second = await api.book(b, p, MON_9);
  assert.equal(second.status, 201);
  const before = api.clock.now;
  api.clock.now = new Date(at('06:06'));
  assert.equal((await api.call('POST', `/v1/bookings/${second.body.id}/cancel`, {}, b.token)).body.error?.code, 'CHANGE_NOT_ALLOWED');
  api.clock.now = before;
  const q = await api.addProvider({ cutoff: null });
  assert.equal((await api.book(a, q, MON_9)).body.canCancel, false);
});
test('reschedule moves the booking, can overlap itself, and cannot take a used slot', async () => {
  const p = await api.addProvider(), a = await api.customer(), b = await api.customer();
  const mine = await api.book(a, p, MON_8);
  await api.book(b, p, at('10:00'));
  const move = (t: string) => api.call('POST', `/v1/bookings/${mine.body.id}/reschedule`, { startsAt: t }, a.token);
  assert.equal((await move(at('09:30'))).body.error.code, 'SLOT_UNAVAILABLE');
  const moved = await move(at('08:30'));
  assert.equal(moved.body.startsAt, '2027-01-04T05:30:00.000Z');
  assert.equal(moved.body.events.at(-1).type, 'rescheduled');
});
test('manual confirmation, legal status order, roles and the event log', async () => {
  const p = await api.addProvider({ mode: 'manual' }), c = await api.customer();
  const owner = await api.addStaff(p.businessId, 'owner'), washer = await api.addStaff(p.businessId, 'wash_bay');
  const outsider = await api.addStaff((await api.addProvider()).businessId, 'owner');
  const b = await api.book(c, p, MON_8);
  assert.equal(b.body.status, 'pending_confirmation');
  const set = (token: string, status: string, reason?: string) => api.call('POST', `/v1/business/bookings/${b.body.id}/status`, { status, reason }, token);
  assert.equal((await set(c.token, 'confirmed')).status, 404);
  assert.equal((await set(outsider.token, 'confirmed')).status, 404);
  assert.equal((await set(washer.token, 'confirmed')).status, 403);
  assert.equal((await set(owner.token, 'washing')).body.error.code, 'INVALID_STATUS_CHANGE');
  assert.equal((await set(owner.token, 'cancelled')).body.error.code, 'REASON_REQUIRED');
  for (const s of ['confirmed', 'vehicle_received']) assert.equal((await set(owner.token, s)).body.status, s);
  for (const s of ['washing', 'quality_inspection', 'completed']) assert.equal((await set(washer.token, s)).body.status, s);
  for (const s of ['ready_for_collection', 'collected']) assert.equal((await set(owner.token, s)).body.status, s);
  assert.equal((await set(owner.token, 'washing')).status, 409);
  const { rows } = await api.pool.query('SELECT to_status, actor_user_id, actor_role FROM booking_events WHERE booking_id = $1 ORDER BY id', [b.body.id]);
  assert.equal(rows.length, 8);
  assert.deepEqual([rows[3].actor_user_id, rows[3].actor_role], [washer.id, 'wash_bay']);
  await assert.rejects(api.pool.query('DELETE FROM booking_events WHERE booking_id = $1', [b.body.id]), /append-only/);
  assert.match(api.messages.at(-2)!.text, /ready at/); assert.match(api.messages.at(-1)!.text, /Thank you for washing/);
});
test('a failed SMS does not lose the booking', async () => {
  const p = await api.addProvider(), c = await api.customer();
  api.state.smsFails = true;
  const b = await api.book(c, p, MON_8);
  api.state.smsFails = false;
  assert.equal(b.status, 201);
  assert.equal((await api.pool.query('SELECT sms_status FROM notifications WHERE booking_id = $1', [b.body.id])).rows[0].sms_status, 'failed');
});
