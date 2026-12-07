import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSafety } from '../src/safety.js';

const policy = {
  status: 'approved',
  ambient_limit_minutes: 120,
  hot_limit_minutes: 120,
  chilled_limit_minutes: 120,
  minimum_hot_c: 60,
  maximum_chilled_c: 4,
  route_buffer_minutes: 10
};

test('blocks previously served food even with time left', () => {
  const result = evaluateSafety({
    previously_served: 1, held_mode: 'hot', measured_c: 65, off_heat_at: new Date(Date.now() - 5 * 60_000).toISOString()
  }, policy);
  assert.equal(result.code, 'PREVIOUSLY_SERVED');
});

test('blocks expired ambient food and unverified chilled temperature', () => {
  const expired = evaluateSafety({
    previously_served: 0, held_mode: 'ambient', off_heat_at: new Date(Date.now() - 130 * 60_000).toISOString()
  }, policy);
  assert.equal(expired.code, 'WINDOW_CLOSED');
  const missingTemperature = evaluateSafety({
    previously_served: 0, held_mode: 'chilled', measured_c: null, off_heat_at: new Date(Date.now() - 5 * 60_000).toISOString()
  }, policy);
  assert.equal(missingTemperature.code, 'CHILLED_TEMPERATURE_UNVERIFIED');
});

test('approved hot batch receives a server-calculated deadline', () => {
  const offHeat = new Date(Date.now() - 5 * 60_000).toISOString();
  const result = evaluateSafety({
    previously_served: 0, held_mode: 'hot', measured_c: 65, off_heat_at: offHeat
  }, policy);
  assert.equal(result.eligible, true);
  assert.equal(new Date(result.deadlineAt).getTime(), new Date(offHeat).getTime() + 120 * 60_000);
});
