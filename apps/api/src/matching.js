import { parseArray } from './db.js';

function routeMinutes(routes, from, to) {
  const item = routes.find((r) => r.from_zone === from && r.to_zone === to);
  return item ? Number(item.minutes) : null;
}

export function rankAnchors(listing, profiles, routes, policy, now = new Date()) {
  const allergens = parseArray(listing.allergens_json).map((s) => String(s).toLowerCase());
  const dietary = parseArray(listing.dietary_json).map((s) => String(s).toLowerCase());
  const results = [];
  for (const profile of profiles) {
    const reasons = [];
    if (profile.status !== 'approved') reasons.push('organization not approved');
    if (Number(profile.free_portions) < Number(listing.portions)) reasons.push('insufficient capacity');
    const excluded = parseArray(profile.allergens_excluded_json).map((s) => String(s).toLowerCase());
    if (allergens.some((a) => excluded.includes(a))) reasons.push('allergen conflict');
    const supported = parseArray(profile.dietary_supported_json).map((s) => String(s).toLowerCase());
    if (dietary.some((d) => !supported.includes(d))) reasons.push('dietary requirement not supported');
    const travel = routeMinutes(routes, listing.pickup_zone, profile.zone);
    if (travel === null) reasons.push('no verified route estimate');
    if (travel !== null) {
      const arrival = new Date(now.getTime() + (travel + Number(policy.route_buffer_minutes)) * 60_000);
      if (arrival >= new Date(listing.deadline_at)) reasons.push('food deadline cannot be met');
      if (arrival >= new Date(profile.receives_until)) reasons.push('receiving deadline cannot be met');
    }
    results.push({
      organizationId: profile.organization_id,
      eligible: reasons.length === 0,
      reasons,
      travelMinutes: travel,
      score: reasons.length ? null : Math.max(0, 1 - travel / 60)
    });
  }
  return results.sort((a, b) => Number(b.eligible) - Number(a.eligible) || (b.score ?? -1) - (a.score ?? -1));
}

export function rankVolunteerTeams(listing, profiles, routes, policy, now = new Date()) {
  const byId = new Map(profiles.map((p) => [p.user_id, p]));
  const results = [];
  for (const profile of profiles) {
    const partner = byId.get(profile.partner_user_id);
    const reasons = [];
    if (profile.status !== 'active' || Number(profile.active) !== 1) reasons.push('volunteer unavailable');
    if (!partner || partner.status !== 'active' || Number(partner.active) !== 1) reasons.push('approved partner unavailable');
    if (partner && partner.partner_user_id !== profile.user_id) reasons.push('partner pairing not reciprocal');
    if (Number(profile.max_kg) < Number(listing.estimated_kg)) reasons.push('vehicle capacity too small');
    const toPickup = routeMinutes(routes, profile.zone, listing.pickup_zone);
    const toAnchor = routeMinutes(routes, listing.pickup_zone, listing.anchor_zone);
    if (toPickup === null || toAnchor === null) reasons.push('no verified route estimate');
    if (toPickup !== null && toAnchor !== null) {
      const arrival = new Date(now.getTime() + (toPickup + toAnchor + Number(policy.route_buffer_minutes)) * 60_000);
      for (const cutoff of [listing.deadline_at, profile.available_until, profile.night_cutoff, partner?.available_until, partner?.night_cutoff]) {
        if (cutoff && arrival >= new Date(cutoff)) {
          reasons.push('deadline or availability cannot be met');
          break;
        }
      }
    }
    const routeFit = toPickup === null ? 0 : Math.max(0, 1 - toPickup / 30);
    const showsUp = Number(profile.acceptance_rate ?? 0.5);
    const fairShare = Math.max(0, 1 - Number(profile.completed_this_week ?? 0) / 2);
    const score = 0.5 * routeFit + 0.3 * showsUp + 0.2 * fairShare;
    results.push({
      userId: profile.user_id,
      partnerUserId: partner?.user_id ?? null,
      eligible: reasons.length === 0,
      reasons,
      score: reasons.length ? null : Number(score.toFixed(3)),
      components: { routeFit, showsUp, fairShare }
    });
  }
  return results.sort((a, b) => Number(b.eligible) - Number(a.eligible) || (b.score ?? -1) - (a.score ?? -1));
}
