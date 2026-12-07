const MODES = {
  ambient: { limit: 'ambient_limit_minutes' },
  hot: { limit: 'hot_limit_minutes' },
  chilled: { limit: 'chilled_limit_minutes' }
};

export function evaluateSafety(listing, policy, now = new Date()) {
  const fail = (code, message) => ({ eligible: false, code, message, deadlineAt: null });
  if (!policy || policy.status !== 'approved') {
    return fail('POLICY_NOT_APPROVED', 'An approved food safety policy is required.');
  }
  if (listing.previously_served === 1 || listing.previouslyServed === true) {
    return fail('PREVIOUSLY_SERVED', 'Previously served food cannot be listed.');
  }
  const mode = listing.held_mode ?? listing.heldMode;
  if (!MODES[mode]) return fail('HOLDING_UNKNOWN', 'Select how the food was held.');
  const sourceTime = listing.off_heat_at ?? listing.offHeatAt;
  const offHeat = new Date(sourceTime);
  if (!Number.isFinite(offHeat.getTime())) return fail('TIME_INVALID', 'A valid off-heat time is required.');
  const current = now instanceof Date ? now : new Date(now);
  if (offHeat.getTime() > current.getTime() + 5 * 60_000) {
    return fail('TIME_IN_FUTURE', 'Off-heat time cannot be in the future.');
  }
  const measured = listing.measured_c ?? listing.measuredC;
  if (mode === 'hot' && (measured === null || measured === undefined || measured === '' ||
      !Number.isFinite(Number(measured)) || Number(measured) < policy.minimum_hot_c)) {
    return fail('HOT_TEMPERATURE_UNVERIFIED', 'Hot holding temperature is missing or below the approved minimum.');
  }
  if (mode === 'chilled' && (measured === null || measured === undefined || measured === '' ||
      !Number.isFinite(Number(measured)) || Number(measured) > policy.maximum_chilled_c)) {
    return fail('CHILLED_TEMPERATURE_UNVERIFIED', 'Chilled holding temperature is missing or above the approved maximum.');
  }
  const minutes = Number(policy[MODES[mode].limit]);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    return fail('POLICY_INVALID', 'The holding limit is not configured.');
  }
  const deadline = new Date(offHeat.getTime() + minutes * 60_000);
  const buffer = Number(policy.route_buffer_minutes);
  if (deadline.getTime() <= current.getTime() + buffer * 60_000) {
    return fail('WINDOW_CLOSED', 'Insufficient time remains under the approved policy.');
  }
  return {
    eligible: true,
    code: 'ELIGIBLE',
    message: 'Eligible under the selected policy, subject to human checks at pickup and receipt.',
    deadlineAt: deadline.toISOString(),
    remainingMinutes: Math.floor((deadline.getTime() - current.getTime()) / 60_000)
  };
}
