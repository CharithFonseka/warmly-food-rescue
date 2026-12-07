import { all, audit, first, id, nowIso, run } from './db.js';
import { ApiError } from './http.js';
import { evaluateSafety } from './safety.js';
import { rankAnchors, rankVolunteerTeams } from './matching.js';

const ACTIVE = new Set(['draft', 'eligible', 'anchor_offered', 'volunteer_offered', 'assigned', 'pickup_pending', 'in_transit', 'received']);

async function notifyUser(db, userId, listingId, type, payload = {}) {
  await run(db, `
    INSERT INTO notifications (id, user_id, listing_id, type, channel, status, payload_json, created_at)
    VALUES (?, ?, ?, ?, 'in_app', 'pending', ?, ?)
  `, id(), userId, listingId, type, JSON.stringify(payload), nowIso());
}

async function notifyOrganization(db, organizationId, listingId, type, payload = {}) {
  const users = await all(db,
    "SELECT id FROM users WHERE organization_id = ? AND status = 'active'",
    organizationId
  );
  for (const user of users) await notifyUser(db, user.id, listingId, type, payload);
}

export async function getListing(db, listingId) {
  const listing = await first(db, 'SELECT * FROM listings WHERE id = ?', listingId);
  if (!listing) throw new ApiError(404, 'NOT_FOUND', 'Listing not found.');
  return listing;
}

export function canReadListing(user, listing) {
  return user.role === 'admin' || user.role === 'coordinator' ||
    user.organization_id === listing.donor_organization_id ||
    user.organization_id === listing.anchor_organization_id ||
    user.id === listing.volunteer_user_id || user.id === listing.partner_user_id;
}

export async function activePolicy(db, scope) {
  return first(db,
    'SELECT * FROM policies WHERE scope = ? AND status = ? ORDER BY approved_at DESC LIMIT 1',
    scope, 'approved'
  );
}

async function routeRows(db) {
  return all(db, 'SELECT from_zone, to_zone, minutes FROM route_estimates');
}

async function createAnchorOffer(db, listing, policy, actorId) {
  const tried = await all(db,
    "SELECT target_organization_id FROM offers WHERE listing_id = ? AND kind = 'anchor' AND status IN ('declined','expired')",
    listing.id
  );
  const triedIds = new Set(tried.map((row) => row.target_organization_id));
  const profiles = await all(db, `
    SELECT ap.*, o.zone, o.status
    FROM anchor_profiles ap JOIN organizations o ON o.id = ap.organization_id
    WHERE o.kind = 'anchor'
  `);
  const ranked = rankAnchors(listing, profiles, await routeRows(db), policy, new Date());
  const winner = ranked.find((r) => r.eligible && !triedIds.has(r.organizationId));
  if (!winner) {
    await audit(db, { listingId: listing.id, actorId, type: 'match.none', data: { candidates: ranked }, policyId: policy.id });
    return { status: 'eligible', candidateCount: ranked.length, reason: 'No eligible anchor is available.' };
  }
  const at = nowIso();
  const offerId = id();
  const expiry = new Date(Math.min(Date.now() + 5 * 60_000, new Date(listing.deadline_at).getTime())).toISOString();
  const changed = await run(db,
    "UPDATE listings SET status = 'anchor_offered', updated_at = ?, version = version + 1 WHERE id = ? AND status = 'eligible'",
    at, listing.id
  );
  if (changed.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Listing state changed. Refresh and retry.');
  await run(db, `
    INSERT INTO offers (id, listing_id, kind, target_organization_id, status, score, explanation_json, expires_at, created_at)
    VALUES (?, ?, 'anchor', ?, 'pending', ?, ?, ?, ?)
  `, offerId, listing.id, winner.organizationId, winner.score, JSON.stringify(ranked), expiry, at);
  await audit(db, { listingId: listing.id, actorId, type: 'anchor.offered', from: 'eligible', to: 'anchor_offered', data: { offerId, target: winner.organizationId, ranked }, policyId: policy.id });
  await notifyOrganization(db, winner.organizationId, listing.id, 'anchor.offer', { offerId, expiresAt: expiry });
  return { status: 'anchor_offered', offerId, expiresAt: expiry, targetOrganizationId: winner.organizationId };
}

export async function publishListing(db, listingId, user, mode) {
  const listing = await getListing(db, listingId);
  if (listing.created_by !== user.id || listing.donor_organization_id !== user.organization_id) {
    throw new ApiError(403, 'FORBIDDEN', 'Only the listing owner may publish it.');
  }
  if (listing.status !== 'draft') throw new ApiError(409, 'STATE_CHANGED', 'Only a draft can be published.');
  if (!listing.menu_source || !listing.dietary_source) {
    throw new ApiError(400, 'EVIDENCE_REQUIRED', 'Menu and dietary evidence sources are required.');
  }
  const policy = await activePolicy(db, mode);
  const result = evaluateSafety(listing, policy, new Date());
  if (!result.eligible) {
    await audit(db, { listingId, actorId: user.id, type: 'listing.blocked', from: 'draft', to: 'draft', data: { code: result.code }, policyId: policy?.id });
    throw new ApiError(422, result.code, result.message);
  }
  const at = nowIso();
  const changed = await run(db, `
    UPDATE listings SET status = 'eligible', policy_id = ?, deadline_at = ?, updated_at = ?, version = version + 1
    WHERE id = ? AND status = 'draft'
  `, policy.id, result.deadlineAt, at, listingId);
  if (changed.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Listing state changed. Refresh and retry.');
  await audit(db, { listingId, actorId: user.id, type: 'listing.published', from: 'draft', to: 'eligible', data: { deadlineAt: result.deadlineAt }, policyId: policy.id });
  const updated = await getListing(db, listingId);
  return createAnchorOffer(db, updated, policy, user.id);
}

export async function retryMatching(db, listingId, user) {
  const listing = await getListing(db, listingId);
  if (!['eligible', 'volunteer_offered'].includes(listing.status)) {
    throw new ApiError(409, 'STATE_CHANGED', 'Listing is not waiting for a match.');
  }
  const pending = await first(db,
    "SELECT id FROM offers WHERE listing_id = ? AND status = 'pending' LIMIT 1",
    listingId
  );
  if (pending) throw new ApiError(409, 'OFFER_PENDING', 'A match offer is already pending.');
  const policy = await first(db, 'SELECT * FROM policies WHERE id = ?', listing.policy_id);
  const safety = evaluateSafety(listing, policy, new Date());
  if (!safety.eligible) throw new ApiError(422, safety.code, safety.message);
  return listing.status === 'eligible'
    ? createAnchorOffer(db, listing, policy, user.id)
    : createVolunteerOffer(db, listing, policy, user.id);
}

async function createVolunteerOffer(db, listing, policy, actorId) {
  const tried = await all(db,
    "SELECT target_user_id FROM offers WHERE listing_id = ? AND kind = 'volunteer' AND status IN ('declined','expired')",
    listing.id
  );
  const triedIds = new Set(tried.map((row) => row.target_user_id));
  const anchor = await first(db, 'SELECT zone FROM organizations WHERE id = ?', listing.anchor_organization_id);
  const profiles = await all(db, `
    SELECT vp.*, u.status, u.organization_id
    FROM volunteer_profiles vp JOIN users u ON u.id = vp.user_id
    JOIN organizations o ON o.id = u.organization_id
    WHERE o.kind = 'volunteer_group' AND o.status = 'approved'
  `);
  const ranked = rankVolunteerTeams(
    { ...listing, anchor_zone: anchor.zone }, profiles, await routeRows(db), policy, new Date()
  );
  const winner = ranked.find((r) => r.eligible && !triedIds.has(r.userId));
  if (!winner) {
    await audit(db, { listingId: listing.id, actorId, type: 'volunteer.none', data: { ranked }, policyId: policy.id });
    return { status: 'volunteer_offered', reason: 'Anchor accepted; no eligible volunteer team is available.', candidateCount: ranked.length };
  }
  const offerId = id();
  const at = nowIso();
  const expiry = new Date(Math.min(Date.now() + 5 * 60_000, new Date(listing.deadline_at).getTime())).toISOString();
  await run(db, `
    INSERT INTO offers (id, listing_id, kind, target_user_id, status, score, explanation_json, expires_at, created_at)
    VALUES (?, ?, 'volunteer', ?, 'pending', ?, ?, ?, ?)
  `, offerId, listing.id, winner.userId, winner.score, JSON.stringify(ranked), expiry, at);
  await audit(db, { listingId: listing.id, actorId, type: 'volunteer.offered', data: { offerId, target: winner.userId, ranked }, policyId: policy.id });
  await notifyUser(db, winner.userId, listing.id, 'volunteer.offer', { offerId, expiresAt: expiry });
  return { status: 'volunteer_offered', offerId, expiresAt: expiry, targetUserId: winner.userId };
}

export async function acceptAnchorOffer(db, offerId, user) {
  const offer = await first(db, 'SELECT * FROM offers WHERE id = ? AND kind = ?', offerId, 'anchor');
  if (!offer) throw new ApiError(404, 'NOT_FOUND', 'Offer not found.');
  if (offer.target_organization_id !== user.organization_id) throw new ApiError(403, 'FORBIDDEN', 'This offer belongs to another organization.');
  if (offer.status !== 'pending' || offer.expires_at <= nowIso()) throw new ApiError(409, 'OFFER_EXPIRED', 'Offer is no longer available.');
  const listing = await getListing(db, offer.listing_id);
  const at = nowIso();
  let changes;
  try {
    changes = await db.batch([
      db.prepare(`
        INSERT INTO anchor_reservations (listing_id, anchor_organization_id, portions, status, created_at, updated_at)
        SELECT l.id, ?, l.portions, 'reserved', ?, ?
        FROM listings l JOIN offers o ON o.listing_id = l.id
        WHERE l.id = ? AND l.status = 'anchor_offered' AND o.id = ?
          AND o.status = 'pending' AND o.expires_at > ? AND o.target_organization_id = ?
      `).bind(user.organization_id, at, at, listing.id, offerId, at, user.organization_id),
      db.prepare(`
        UPDATE listings SET status = 'volunteer_offered', anchor_organization_id = ?, updated_at = ?, version = version + 1
        WHERE id = ? AND status = 'anchor_offered'
          AND EXISTS (SELECT 1 FROM anchor_reservations WHERE listing_id = ? AND status = 'reserved')
      `).bind(user.organization_id, at, listing.id, listing.id),
      db.prepare(`
        UPDATE offers SET status = 'accepted', responded_at = ?
        WHERE id = ? AND status = 'pending'
          AND EXISTS (SELECT 1 FROM listings WHERE id = ? AND status = 'volunteer_offered' AND anchor_organization_id = ?)
      `).bind(at, offerId, listing.id, user.organization_id)
    ]);
  } catch (error) {
    if (String(error).includes('capacity exceeded')) throw new ApiError(409, 'ANCHOR_CAPACITY_FULL', 'Anchor capacity is no longer available.');
    throw error;
  }
  if (changes.some((item) => item.meta?.changes !== 1)) throw new ApiError(409, 'STATE_CHANGED', 'Listing was already assigned or changed.');
  await audit(db, { listingId: listing.id, actorId: user.id, type: 'anchor.accepted', from: 'anchor_offered', to: 'volunteer_offered', data: { offerId }, policyId: listing.policy_id });
  await notifyUser(db, listing.created_by, listing.id, 'anchor.accepted', { organizationId: user.organization_id });
  const policy = await first(db, 'SELECT * FROM policies WHERE id = ?', listing.policy_id);
  return createVolunteerOffer(db, await getListing(db, listing.id), policy, user.id);
}

export async function acceptVolunteerOffer(db, offerId, user) {
  const offer = await first(db, 'SELECT * FROM offers WHERE id = ? AND kind = ?', offerId, 'volunteer');
  if (!offer) throw new ApiError(404, 'NOT_FOUND', 'Offer not found.');
  if (offer.target_user_id !== user.id) throw new ApiError(403, 'FORBIDDEN', 'This offer belongs to another volunteer.');
  if (offer.status !== 'pending' || offer.expires_at <= nowIso()) throw new ApiError(409, 'OFFER_EXPIRED', 'Offer is no longer available.');
  const profile = await first(db, 'SELECT partner_user_id FROM volunteer_profiles WHERE user_id = ? AND active = 1', user.id);
  if (!profile?.partner_user_id) throw new ApiError(422, 'PARTNER_REQUIRED', 'An approved partner is required.');
  const partner = await first(db,
    "SELECT user_id FROM volunteer_profiles WHERE user_id = ? AND partner_user_id = ? AND active = 1 AND available_until > ? AND night_cutoff > ?",
    profile.partner_user_id, user.id, nowIso(), nowIso()
  );
  if (!partner) throw new ApiError(422, 'PARTNER_UNAVAILABLE', 'The paired volunteer is no longer available.');
  const listing = await getListing(db, offer.listing_id);
  if (new Date(listing.deadline_at) <= new Date()) throw new ApiError(409, 'WINDOW_CLOSED', 'The food window has closed.');
  const at = nowIso();
  const changed = await run(db, `
    UPDATE listings SET status = 'pickup_pending', volunteer_user_id = ?, partner_user_id = ?, updated_at = ?, version = version + 1
    WHERE id = ? AND status = 'volunteer_offered' AND volunteer_user_id IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM listings x
        WHERE x.id != ? AND x.status IN ('assigned','pickup_pending','in_transit')
          AND (x.volunteer_user_id IN (?, ?) OR x.partner_user_id IN (?, ?))
      )
  `, user.id, profile.partner_user_id, at, listing.id, listing.id,
    user.id, profile.partner_user_id, user.id, profile.partner_user_id);
  if (changed.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Listing was already assigned or changed.');
  await run(db, "UPDATE offers SET status = 'accepted', responded_at = ? WHERE id = ? AND status = 'pending'", at, offerId);
  await run(db, 'INSERT OR IGNORE INTO handovers (listing_id) VALUES (?)', listing.id);
  await audit(db, { listingId: listing.id, actorId: user.id, type: 'volunteer.accepted', from: 'volunteer_offered', to: 'pickup_pending', data: { offerId, partner: profile.partner_user_id }, policyId: listing.policy_id });
  await notifyUser(db, listing.created_by, listing.id, 'volunteer.assigned', { userId: user.id });
  await notifyOrganization(db, listing.anchor_organization_id, listing.id, 'volunteer.assigned', { userId: user.id });
  return { listingId: listing.id, status: 'pickup_pending' };
}

export async function declineOffer(db, offerId, user) {
  const offer = await first(db, 'SELECT * FROM offers WHERE id = ?', offerId);
  if (!offer) throw new ApiError(404, 'NOT_FOUND', 'Offer not found.');
  if (offer.kind === 'anchor' && offer.target_organization_id !== user.organization_id) throw new ApiError(403, 'FORBIDDEN', 'Wrong organization.');
  if (offer.kind === 'volunteer' && offer.target_user_id !== user.id) throw new ApiError(403, 'FORBIDDEN', 'Wrong volunteer.');
  const at = nowIso();
  const result = await run(db, "UPDATE offers SET status = 'declined', responded_at = ? WHERE id = ? AND status = 'pending'", at, offerId);
  if (result.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Offer is no longer pending.');
  const nextStatus = offer.kind === 'anchor' ? 'eligible' : 'volunteer_offered';
  await run(db, 'UPDATE listings SET status = ?, updated_at = ? WHERE id = ? AND status = ?', nextStatus, at, offer.listing_id, offer.kind === 'anchor' ? 'anchor_offered' : 'volunteer_offered');
  await audit(db, { listingId: offer.listing_id, actorId: user.id, type: 'offer.declined', data: { offerId, kind: offer.kind } });
  const listing = await getListing(db, offer.listing_id);
  const policy = await first(db, 'SELECT * FROM policies WHERE id = ?', listing.policy_id);
  return offer.kind === 'anchor'
    ? createAnchorOffer(db, listing, policy, user.id)
    : createVolunteerOffer(db, listing, policy, user.id);
}

export async function processDueOffers(db) {
  const at = nowIso();
  const due = await all(db,
    "SELECT * FROM offers WHERE status = 'pending' AND expires_at <= ? ORDER BY expires_at LIMIT 50",
    at
  );
  const outcomes = [];
  for (const offer of due) {
    const expired = await run(db,
      "UPDATE offers SET status = 'expired', responded_at = ? WHERE id = ? AND status = 'pending'",
      at, offer.id
    );
    if (expired.meta?.changes !== 1) continue;
    const listing = await getListing(db, offer.listing_id);
    await audit(db, { listingId: listing.id, type: 'offer.expired', data: { offerId: offer.id, kind: offer.kind }, policyId: listing.policy_id });
    if (!['anchor_offered', 'volunteer_offered'].includes(listing.status)) continue;
    if (new Date(listing.deadline_at) <= new Date(at)) {
      await run(db, "UPDATE listings SET status = 'expired', updated_at = ? WHERE id = ? AND status IN ('anchor_offered','volunteer_offered')", at, listing.id);
      await run(db, "UPDATE anchor_reservations SET status = 'released', updated_at = ? WHERE listing_id = ? AND status = 'reserved'", at, listing.id);
      await audit(db, { listingId: listing.id, type: 'listing.expired', from: listing.status, to: 'expired', policyId: listing.policy_id });
      outcomes.push({ listingId: listing.id, status: 'expired' });
      continue;
    }
    const policy = await first(db, 'SELECT * FROM policies WHERE id = ?', listing.policy_id);
    if (offer.kind === 'anchor') {
      await run(db, "UPDATE listings SET status = 'eligible', updated_at = ? WHERE id = ? AND status = 'anchor_offered'", at, listing.id);
      outcomes.push(await createAnchorOffer(db, await getListing(db, listing.id), policy, null));
    } else {
      outcomes.push(await createVolunteerOffer(db, listing, policy, null));
    }
  }
  const overdue = await all(db, `
    SELECT id, status, policy_id FROM listings
    WHERE deadline_at <= ? AND status IN ('eligible','anchor_offered','volunteer_offered','pickup_pending','in_transit')
    LIMIT 50
  `, at);
  for (const item of overdue) {
    const next = item.status === 'in_transit' ? 'incident' : 'expired';
    const changed = await run(db,
      'UPDATE listings SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
      next, at, item.id, item.status
    );
    if (changed.meta?.changes !== 1) continue;
    await run(db, "UPDATE anchor_reservations SET status = 'released', updated_at = ? WHERE listing_id = ? AND status = 'reserved'", at, item.id);
    await audit(db, { listingId: item.id, type: 'listing.deadline_reached', from: item.status, to: next, policyId: item.policy_id });
    outcomes.push({ listingId: item.id, status: next });
  }
  return outcomes;
}

export async function confirmPickup(db, listingId, user, side) {
  const listing = await getListing(db, listingId);
  if (listing.status !== 'pickup_pending') throw new ApiError(409, 'STATE_CHANGED', 'Pickup is not pending.');
  if (new Date(listing.deadline_at) <= new Date()) throw new ApiError(409, 'WINDOW_CLOSED', 'The food window has closed.');
  if (side === 'donor' && user.organization_id !== listing.donor_organization_id) throw new ApiError(403, 'FORBIDDEN', 'Wrong donor.');
  if (side === 'volunteer' && user.id !== listing.volunteer_user_id) throw new ApiError(403, 'FORBIDDEN', 'Wrong volunteer.');
  const column = side === 'donor' ? 'donor_confirmed_at' : 'volunteer_confirmed_at';
  const userColumn = side === 'donor' ? 'donor_user_id' : 'volunteer_user_id';
  const at = nowIso();
  const result = await run(db,
    `UPDATE handovers SET ${column} = ?, ${userColumn} = ? WHERE listing_id = ? AND ${column} IS NULL`,
    at, user.id, listingId
  );
  if (result.meta?.changes !== 1) throw new ApiError(409, 'ALREADY_CONFIRMED', 'This side already confirmed pickup.');
  await audit(db, { listingId, actorId: user.id, type: `pickup.${side}.confirmed`, data: {}, policyId: listing.policy_id });
  const handover = await first(db, 'SELECT * FROM handovers WHERE listing_id = ?', listingId);
  if (handover.donor_confirmed_at && handover.volunteer_confirmed_at) {
    const moved = await run(db, "UPDATE listings SET status = 'in_transit', updated_at = ? WHERE id = ? AND status = 'pickup_pending'", at, listingId);
    if (moved.meta?.changes === 1) await audit(db, { listingId, actorId: user.id, type: 'pickup.complete', from: 'pickup_pending', to: 'in_transit', policyId: listing.policy_id });
    if (moved.meta?.changes === 1) await notifyOrganization(db, listing.anchor_organization_id, listingId, 'pickup.complete');
  }
  return { listingId, status: (await getListing(db, listingId)).status };
}

export async function receiveListing(db, listingId, user, details) {
  const listing = await getListing(db, listingId);
  if (listing.anchor_organization_id !== user.organization_id) throw new ApiError(403, 'FORBIDDEN', 'Wrong receiving organization.');
  if (listing.status !== 'in_transit') throw new ApiError(409, 'STATE_CHANGED', 'Listing is not in transit.');
  if (!['served', 'chilled', 'rejected'].includes(details.handlingMode)) throw new ApiError(400, 'INVALID_HANDLING', 'Choose served, chilled, or rejected.');
  const at = nowIso();
  const late = new Date(at) > new Date(listing.deadline_at);
  const discrepancy = details.receivedPortions !== Number(listing.portions);
  const status = details.handlingMode === 'rejected' || late || discrepancy ? 'incident' : 'closed';
  await run(db, `
    UPDATE handovers SET anchor_user_id = ?, received_at = ?, received_portions = ?,
      handling_mode = ?, handling_at = ?, notes = ? WHERE listing_id = ? AND received_at IS NULL
  `, user.id, at, details.receivedPortions, details.handlingMode, at, details.notes ?? null, listingId);
  const changed = await run(db,
    'UPDATE listings SET status = ?, updated_at = ? WHERE id = ? AND status = ?',
    status, at, listingId, 'in_transit'
  );
  if (changed.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Listing state changed.');
  if (status === 'closed') {
    await run(db, 'UPDATE anchor_profiles SET free_portions = MAX(0, free_portions - ?) WHERE organization_id = ?', details.receivedPortions, user.organization_id);
    await run(db, "UPDATE anchor_reservations SET status = 'consumed', updated_at = ? WHERE listing_id = ? AND status = 'reserved'", at, listingId);
  } else {
    await run(db, "UPDATE anchor_reservations SET status = 'released', updated_at = ? WHERE listing_id = ? AND status = 'reserved'", at, listingId);
  }
  await audit(db, { listingId, actorId: user.id, type: 'anchor.received', from: 'in_transit', to: status, data: { receivedPortions: details.receivedPortions, handlingMode: details.handlingMode, late, discrepancy }, policyId: listing.policy_id });
  await notifyUser(db, listing.created_by, listingId, 'anchor.received', { status });
  await notifyUser(db, listing.volunteer_user_id, listingId, 'anchor.received', { status });
  return { listingId, status, late, discrepancy };
}

export async function stopRescue(db, listingId, user, reason) {
  const listing = await getListing(db, listingId);
  if (!ACTIVE.has(listing.status) || listing.status === 'draft') throw new ApiError(409, 'STATE_CHANGED', 'Rescue is not active.');
  if (![listing.volunteer_user_id, listing.partner_user_id].includes(user.id) &&
      !['admin', 'coordinator'].includes(user.role)) {
    throw new ApiError(403, 'FORBIDDEN', 'Only assigned volunteers or coordinators can stop this rescue.');
  }
  const at = nowIso();
  const changed = await run(db, `
    UPDATE listings SET status = 'incident', updated_at = ? WHERE id = ? AND status = ?
  `, at, listingId, listing.status);
  if (changed.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Listing state changed.');
  await run(db, "UPDATE anchor_reservations SET status = 'released', updated_at = ? WHERE listing_id = ? AND status = 'reserved'", at, listingId);
  await audit(db, { listingId, actorId: user.id, type: 'rescue.stopped', from: listing.status, to: 'incident', data: { reason }, policyId: listing.policy_id });
  await notifyUser(db, listing.created_by, listingId, 'rescue.stopped', { reason });
  if (listing.anchor_organization_id) await notifyOrganization(db, listing.anchor_organization_id, listingId, 'rescue.stopped', { reason });
  return { listingId, status: 'incident' };
}
