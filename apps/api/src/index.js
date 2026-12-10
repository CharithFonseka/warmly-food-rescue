import { all, audit, first, id, nowIso, parseArray, run } from './db.js';
import { bootstrapTokenMatches, clearSessionCookie, createInvitation, createSessionForUser, currentUser, redeemInvitation, requireRole, revokeSession, sessionCookie } from './auth.js';
import { DEMO_ACTORS, demoActor, ensureDemoActors } from './demo.js';
import { ApiError, allowPreflight, assertOrigin, errorResponse, isoDate, json, positiveNumber, readJson, requiredString, stringArray, withCors } from './http.js';
import { acceptAnchorOffer, acceptVolunteerOffer, canReadListing, confirmPickup, declineOffer, getListing, processDueOffers, publishListing, receiveListing, retryMatching, stopRescue } from './workflow.js';

function matchPath(path, template) {
  const actual = path.split('/').filter(Boolean);
  const expected = template.split('/').filter(Boolean);
  if (actual.length !== expected.length) return null;
  const params = {};
  for (let i = 0; i < expected.length; i++) {
    if (expected[i].startsWith(':')) params[expected[i].slice(1)] = actual[i];
    else if (expected[i] !== actual[i]) return null;
  }
  return params;
}

function roleForKind(kind) {
  return { donor: 'donor', anchor: 'anchor', volunteer_group: 'volunteer' }[kind];
}

function imageSignatureMatches(bytes, mime) {
  const head = new Uint8Array(bytes.slice(0, 12));
  if (mime === 'image/jpeg') return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (mime === 'image/png') return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => head[i] === byte);
  if (mime === 'image/webp') {
    return String.fromCharCode(...head.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...head.slice(8, 12)) === 'WEBP';
  }
  return false;
}

async function visibleListing(db, user, listing) {
  if (canReadListing(user, listing)) return true;
  const offer = await first(db, `
    SELECT id FROM offers WHERE listing_id = ? AND status = 'pending'
      AND (target_user_id = ? OR target_organization_id = ?)
  `, listing.id, user.id, user.organization_id);
  return Boolean(offer);
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const method = request.method.toUpperCase();
  if (method === 'OPTIONS') return allowPreflight(request, env);
  assertOrigin(request, env);
  if (!env.DB) throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database binding is missing.');

  if (path === '/api/health' && method === 'GET') {
    return json({ ok: true, service: 'warmly-api', mode: env.APP_MODE ?? 'demo' });
  }

  if (path === '/api/demo/actors' && method === 'GET') {
    if (env.APP_MODE !== 'demo') throw new ApiError(404, 'NOT_FOUND', 'Demo access is disabled.');
    return json({ actors: DEMO_ACTORS });
  }
  if (path === '/api/demo/login' && method === 'POST') {
    if (env.APP_MODE !== 'demo') throw new ApiError(404, 'NOT_FOUND', 'Demo access is disabled.');
    const body = await readJson(request);
    if (!DEMO_ACTORS.some((actor) => actor.key === body.actor)) {
      throw new ApiError(400, 'INVALID_ACTOR', 'Choose a demo role.');
    }
    await ensureDemoActors(env.DB, env.APP_MODE);
    const existing = await currentUser(request, env);
    if (existing) await revokeSession(env.DB, existing.session_id);
    const user = await demoActor(env.DB, body.actor);
    const session = await createSessionForUser(env.DB, user.id);
    return json({ user: { id: user.id, role: user.role, displayName: user.display_name,
      organizationId: user.organization_id }, expiresAt: session.expiresAt }, 200,
    { 'set-cookie': sessionCookie(session.sessionToken, request) });
  }

  if (path === '/api/admin/bootstrap' && method === 'POST') {
    const count = await first(env.DB, 'SELECT COUNT(*) AS count FROM users');
    if (Number(count?.count) !== 0) throw new ApiError(409, 'ALREADY_BOOTSTRAPPED', 'Administrator already exists.');
    if (!bootstrapTokenMatches(request.headers.get('x-warmly-bootstrap'), env.BOOTSTRAP_TOKEN)) {
      throw new ApiError(403, 'FORBIDDEN', 'Invalid bootstrap token.');
    }
    const body = await readJson(request);
    const userId = id();
    await run(env.DB,
      "INSERT INTO users (id, role, display_name, locale, status, created_at) VALUES (?, 'admin', ?, 'en', 'active', ?)",
      userId, requiredString(body.displayName, 'displayName', 100), nowIso()
    );
    const invitation = await createInvitation(env.DB, userId, 1);
    return json({ administratorId: userId, invitationToken: invitation.token, expiresAt: invitation.expiresAt }, 201);
  }
  if (path === '/api/admin/recover' && method === 'POST') {
    if (!bootstrapTokenMatches(request.headers.get('x-warmly-bootstrap'), env.BOOTSTRAP_TOKEN)) {
      throw new ApiError(403, 'FORBIDDEN', 'Invalid recovery token.');
    }
    const body = await readJson(request);
    const admin = await first(env.DB,
      "SELECT id FROM users WHERE id = ? AND role = 'admin' AND status = 'active'",
      body.adminUserId
    );
    if (!admin) throw new ApiError(404, 'NOT_FOUND', 'Administrator not found.');
    const invitation = await createInvitation(env.DB, admin.id, 1);
    await audit(env.DB, { actorId: admin.id, type: 'admin.recovery_invite' });
    return json({ invitationToken: invitation.token, expiresAt: invitation.expiresAt });
  }

  if (path === '/api/auth/redeem' && method === 'POST') {
    const body = await readJson(request);
    const result = await redeemInvitation(env.DB, body.token);
    if (!result) throw new ApiError(401, 'INVALID_INVITATION', 'Invitation is invalid or expired.');
    return json({ signedIn: true, expiresAt: result.expiresAt }, 200, { 'set-cookie': sessionCookie(result.sessionToken, request) });
  }

  const user = await currentUser(request, env);
  let params;
  if (path === '/api/auth/me' && method === 'GET') {
    requireRole(user, ['admin', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer', 'coordinator']);
    return json({ user: { id: user.id, organizationId: user.organization_id, role: user.role, displayName: user.display_name, locale: user.locale } });
  }
  if (path === '/api/auth/logout' && method === 'POST') {
    if (user) await revokeSession(env.DB, user.session_id);
    return json({ signedOut: true }, 200, { 'set-cookie': clearSessionCookie(request) });
  }
  if (path === '/api/notifications' && method === 'GET') {
    requireRole(user, ['admin', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer', 'coordinator']);
    const notifications = await all(env.DB,
      'SELECT id, listing_id, type, status, payload_json, created_at, sent_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
      user.id
    );
    return json({ notifications: notifications.map((item) => ({ ...item, payload: JSON.parse(item.payload_json), payload_json: undefined })) });
  }
  if ((params = matchPath(path, '/api/notifications/:id/read')) && method === 'POST') {
    requireRole(user, ['admin', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer', 'coordinator']);
    const changed = await run(env.DB,
      "UPDATE notifications SET status = 'read' WHERE id = ? AND user_id = ?",
      params.id, user.id
    );
    if (changed.meta?.changes !== 1) throw new ApiError(404, 'NOT_FOUND', 'Notification not found.');
    return json({ notificationId: params.id, status: 'read' });
  }

  if (path === '/api/admin/organizations' && method === 'POST') {
    requireRole(user, ['admin']);
    const body = await readJson(request);
    if (!['donor', 'anchor', 'volunteer_group'].includes(body.kind)) throw new ApiError(400, 'INVALID_KIND', 'Invalid organization kind.');
    const organizationId = id();
    await run(env.DB,
      "INSERT INTO organizations (id, kind, name, status, zone, created_at) VALUES (?, ?, ?, 'pending', ?, ?)",
      organizationId, body.kind, requiredString(body.name, 'name', 120), requiredString(body.zone, 'zone', 80), nowIso()
    );
    return json({ organizationId, status: 'pending' }, 201);
  }
  if ((params = matchPath(path, '/api/admin/organizations/:id/approve')) && method === 'POST') {
    requireRole(user, ['admin']);
    const result = await run(env.DB,
      "UPDATE organizations SET status = 'approved' WHERE id = ? AND status = 'pending'",
      params.id
    );
    if (result.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Organization is not pending.');
    await audit(env.DB, { actorId: user.id, type: 'organization.approved', data: { organizationId: params.id } });
    return json({ organizationId: params.id, status: 'approved' });
  }
  if (path === '/api/admin/users' && method === 'POST') {
    requireRole(user, ['admin']);
    const body = await readJson(request);
    const organization = await first(env.DB, 'SELECT * FROM organizations WHERE id = ?', body.organizationId);
    if (!organization || organization.status !== 'approved') throw new ApiError(400, 'INVALID_ORGANIZATION', 'An approved organization is required.');
    if (!['en', 'si', 'ta'].includes(body.locale ?? 'en')) throw new ApiError(400, 'INVALID_LOCALE', 'Invalid locale.');
    const role = body.role ?? roleForKind(organization.kind);
    const allowed = { donor: ['donor', 'donor_manager'], anchor: ['anchor', 'anchor_manager'], volunteer_group: ['volunteer', 'coordinator'] };
    if (!allowed[organization.kind].includes(role)) throw new ApiError(400, 'INVALID_ROLE', 'Role does not match organization.');
    const userId = id();
    await run(env.DB, `
      INSERT INTO users (id, organization_id, role, display_name, phone, locale, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
    `, userId, organization.id, role, requiredString(body.displayName, 'displayName', 100), body.phone ?? null, body.locale ?? 'en', nowIso());
    const invitation = await createInvitation(env.DB, userId);
    await audit(env.DB, { actorId: user.id, type: 'user.invited', data: { userId, organizationId: organization.id } });
    return json({ userId, invitationToken: invitation.token, expiresAt: invitation.expiresAt }, 201);
  }
  if (path === '/api/admin/invitations' && method === 'POST') {
    requireRole(user, ['admin']);
    const body = await readJson(request);
    const target = await first(env.DB,
      "SELECT id FROM users WHERE id = ? AND status = 'active'",
      body.userId
    );
    if (!target) throw new ApiError(404, 'NOT_FOUND', 'Active user not found.');
    const invitation = await createInvitation(env.DB, target.id);
    await audit(env.DB, { actorId: user.id, type: 'user.reinvited', data: { userId: target.id } });
    return json({ userId: target.id, invitationToken: invitation.token, expiresAt: invitation.expiresAt }, 201);
  }
  if (path === '/api/admin/routes' && method === 'PUT') {
    requireRole(user, ['admin']);
    const body = await readJson(request);
    const from = requiredString(body.fromZone, 'fromZone', 80);
    const to = requiredString(body.toZone, 'toZone', 80);
    const minutes = positiveNumber(body.minutes, 'minutes', 600);
    await run(env.DB, `
      INSERT INTO route_estimates (from_zone, to_zone, minutes, source, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(from_zone, to_zone) DO UPDATE SET minutes = excluded.minutes, source = excluded.source, updated_at = excluded.updated_at
    `, from, to, minutes, requiredString(body.source, 'source', 120), nowIso());
    await audit(env.DB, { actorId: user.id, type: 'route.updated', data: { from, to, minutes } });
    return json({ fromZone: from, toZone: to, minutes });
  }
  if (path === '/api/anchors/profile' && method === 'PUT') {
    requireRole(user, ['anchor', 'anchor_manager']);
    const body = await readJson(request);
    const maxPortions = positiveNumber(body.maxPortions, 'maxPortions', 100_000);
    const freePortions = Number(body.freePortions);
    if (!Number.isInteger(freePortions) || freePortions < 0 || freePortions > maxPortions) throw new ApiError(400, 'INVALID_CAPACITY', 'Invalid free portions.');
    const receivesUntil = isoDate(body.receivesUntil, 'receivesUntil');
    const excluded = stringArray(body.allergensExcluded ?? [], 'allergensExcluded');
    const supported = stringArray(body.dietarySupported ?? [], 'dietarySupported');
    await run(env.DB, `
      INSERT INTO anchor_profiles (organization_id, max_portions, free_portions, cold_storage, receives_until, allergens_excluded_json, dietary_supported_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(organization_id) DO UPDATE SET max_portions=excluded.max_portions, free_portions=excluded.free_portions,
      cold_storage=excluded.cold_storage, receives_until=excluded.receives_until,
      allergens_excluded_json=excluded.allergens_excluded_json, dietary_supported_json=excluded.dietary_supported_json, updated_at=excluded.updated_at
    `, user.organization_id, maxPortions, freePortions, body.coldStorage ? 1 : 0, receivesUntil, JSON.stringify(excluded), JSON.stringify(supported), nowIso());
    return json({ organizationId: user.organization_id, updated: true });
  }
  if (path === '/api/volunteers/profile' && method === 'PUT') {
    requireRole(user, ['volunteer', 'coordinator']);
    const body = await readJson(request);
    const partner = await first(env.DB,
      "SELECT id FROM users WHERE id = ? AND organization_id = ? AND role = 'volunteer' AND status = 'active'",
      body.partnerUserId, user.organization_id
    );
    if (!partner || partner.id === user.id) throw new ApiError(400, 'INVALID_PARTNER', 'An active partner in your group is required.');
    await run(env.DB, `
      INSERT INTO volunteer_profiles (user_id, available_until, max_kg, zone, partner_user_id, night_cutoff, active, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(user_id) DO UPDATE SET available_until=excluded.available_until, max_kg=excluded.max_kg,
      zone=excluded.zone, partner_user_id=excluded.partner_user_id, night_cutoff=excluded.night_cutoff, active=1, updated_at=excluded.updated_at
    `, user.id, isoDate(body.availableUntil, 'availableUntil'), positiveNumber(body.maxKg, 'maxKg', 10_000),
    requiredString(body.zone, 'zone', 80), partner.id, isoDate(body.nightCutoff, 'nightCutoff'), nowIso());
    return json({ userId: user.id, updated: true });
  }

  if (path === '/api/listings' && method === 'POST') {
    requireRole(user, ['donor', 'donor_manager']);
    const body = await readJson(request);
    if (!['ambient', 'hot', 'chilled'].includes(body.heldMode)) {
      throw new ApiError(400, 'INVALID_HOLDING', 'Choose ambient, hot, or chilled holding.');
    }
    if (typeof body.previouslyServed !== 'boolean') {
      throw new ApiError(400, 'ATTESTATION_REQUIRED', 'Confirm whether the food was previously served.');
    }
    if (!Number.isInteger(body.portions) || body.portions < 1) {
      throw new ApiError(400, 'INVALID_PORTIONS', 'Portions must be a positive whole number.');
    }
    if (body.measuredC !== null && body.measuredC !== undefined &&
        (!Number.isFinite(Number(body.measuredC)) || Number(body.measuredC) < -30 || Number(body.measuredC) > 150)) {
      throw new ApiError(400, 'INVALID_TEMPERATURE', 'Measured temperature is invalid.');
    }
    const batchReference = requiredString(body.batchReference, 'batchReference', 100);
    const duplicate = await first(env.DB,
      'SELECT id FROM listings WHERE donor_organization_id = ? AND batch_reference = ?',
      user.organization_id, batchReference
    );
    if (duplicate) throw new ApiError(409, 'DUPLICATE_BATCH', 'This batch reference is already listed.');
    const listingId = id();
    await run(env.DB, `
      INSERT INTO listings (id, donor_organization_id, created_by, status, batch_reference, title, menu_source, portions, estimated_kg,
        off_heat_at, held_mode, measured_c, previously_served, allergens_json, dietary_json, dietary_source,
        pickup_zone, pickup_note, created_at, updated_at)
      VALUES (?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, listingId, user.organization_id, user.id, batchReference, requiredString(body.title, 'title', 150),
    body.menuSource ? requiredString(body.menuSource, 'menuSource', 250) : null,
    positiveNumber(body.portions, 'portions'), positiveNumber(body.estimatedKg, 'estimatedKg'),
    isoDate(body.offHeatAt, 'offHeatAt'), requiredString(body.heldMode, 'heldMode', 20),
    body.measuredC ?? null, body.previouslyServed ? 1 : 0,
    JSON.stringify(stringArray(body.allergens ?? [], 'allergens')),
    JSON.stringify(stringArray(body.dietary ?? [], 'dietary')),
    body.dietarySource ? requiredString(body.dietarySource, 'dietarySource', 250) : null,
    requiredString(body.pickupZone, 'pickupZone', 80), body.pickupNote ?? null, nowIso(), nowIso());
    await audit(env.DB, { listingId, actorId: user.id, type: 'listing.created', to: 'draft' });
    return json({ listingId, status: 'draft' }, 201);
  }
  if (path === '/api/listings' && method === 'GET') {
    requireRole(user, ['admin', 'coordinator', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer']);
    const rows = user.role === 'admin' || user.role === 'coordinator'
      ? await all(env.DB, 'SELECT * FROM listings ORDER BY created_at DESC LIMIT 100')
      : await all(env.DB, `
          SELECT DISTINCT l.* FROM listings l LEFT JOIN offers o ON o.listing_id = l.id
          WHERE l.donor_organization_id = ? OR l.anchor_organization_id = ? OR l.volunteer_user_id = ?
            OR l.partner_user_id = ? OR (o.status = 'pending' AND (o.target_user_id = ? OR o.target_organization_id = ?))
          ORDER BY l.created_at DESC LIMIT 100
        `, user.organization_id, user.organization_id, user.id, user.id, user.id, user.organization_id);
    return json({ listings: rows });
  }
  if ((params = matchPath(path, '/api/listings/:id')) && method === 'GET') {
    requireRole(user, ['admin', 'coordinator', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer']);
    const listing = await getListing(env.DB, params.id);
    if (!(await visibleListing(env.DB, user, listing))) throw new ApiError(403, 'FORBIDDEN', 'Listing is not visible to you.');
    return json({ listing: { ...listing, allergens: parseArray(listing.allergens_json), dietary: parseArray(listing.dietary_json), allergens_json: undefined, dietary_json: undefined } });
  }
  if ((params = matchPath(path, '/api/listings/:id')) && method === 'PATCH') {
    requireRole(user, ['donor', 'donor_manager']);
    const listing = await getListing(env.DB, params.id);
    if (listing.created_by !== user.id || listing.status !== 'draft') {
      throw new ApiError(403, 'FORBIDDEN', 'Only the creating donor may edit a draft.');
    }
    const body = await readJson(request);
    if (!['ambient', 'hot', 'chilled'].includes(body.heldMode)) {
      throw new ApiError(400, 'INVALID_HOLDING', 'Choose ambient, hot, or chilled holding.');
    }
    if (typeof body.previouslyServed !== 'boolean') {
      throw new ApiError(400, 'ATTESTATION_REQUIRED', 'Confirm whether the food was previously served.');
    }
    if (!Number.isInteger(body.portions) || body.portions < 1) {
      throw new ApiError(400, 'INVALID_PORTIONS', 'Portions must be a positive whole number.');
    }
    if (body.measuredC !== null && body.measuredC !== undefined &&
        (!Number.isFinite(Number(body.measuredC)) || Number(body.measuredC) < -30 || Number(body.measuredC) > 150)) {
      throw new ApiError(400, 'INVALID_TEMPERATURE', 'Measured temperature is invalid.');
    }
    const changed = await run(env.DB, `
      UPDATE listings SET title = ?, menu_source = ?, portions = ?, estimated_kg = ?, off_heat_at = ?,
        held_mode = ?, measured_c = ?, previously_served = ?, allergens_json = ?, dietary_json = ?,
        dietary_source = ?, pickup_note = ?, updated_at = ?, version = version + 1
      WHERE id = ? AND status = 'draft' AND created_by = ?
    `, requiredString(body.title, 'title', 150), requiredString(body.menuSource, 'menuSource', 250),
    body.portions, positiveNumber(body.estimatedKg, 'estimatedKg'), isoDate(body.offHeatAt, 'offHeatAt'),
    body.heldMode, body.measuredC ?? null, body.previouslyServed ? 1 : 0,
    JSON.stringify(stringArray(body.allergens ?? [], 'allergens')),
    JSON.stringify(stringArray(body.dietary ?? [], 'dietary')),
    requiredString(body.dietarySource, 'dietarySource', 250),
    body.pickupNote ? requiredString(body.pickupNote, 'pickupNote', 250) : null,
    nowIso(), listing.id, user.id);
    if (changed.meta?.changes !== 1) throw new ApiError(409, 'STATE_CHANGED', 'Draft changed. Refresh and retry.');
    await audit(env.DB, { listingId: listing.id, actorId: user.id, type: 'listing.updated', data: { version: listing.version + 1 } });
    return json({ listingId: listing.id, status: 'draft' });
  }
  if ((params = matchPath(path, '/api/listings/:id/publish')) && method === 'POST') {
    requireRole(user, ['donor', 'donor_manager']);
    return json(await publishListing(env.DB, params.id, user, env.APP_MODE ?? 'demo'));
  }
  if ((params = matchPath(path, '/api/listings/:id/match')) && method === 'POST') {
    requireRole(user, ['admin', 'coordinator']);
    return json(await retryMatching(env.DB, params.id, user));
  }
  if ((params = matchPath(path, '/api/listings/:id/pickup/:side')) && method === 'POST') {
    requireRole(user, ['donor', 'donor_manager', 'volunteer']);
    if (!['donor', 'volunteer'].includes(params.side)) throw new ApiError(404, 'NOT_FOUND', 'Unknown pickup side.');
    return json(await confirmPickup(env.DB, params.id, user, params.side));
  }
  if ((params = matchPath(path, '/api/listings/:id/receipt')) && method === 'POST') {
    requireRole(user, ['anchor', 'anchor_manager']);
    const body = await readJson(request);
    const receivedPortions = positiveNumber(body.receivedPortions, 'receivedPortions');
    return json(await receiveListing(env.DB, params.id, user, {
      receivedPortions, handlingMode: body.handlingMode, notes: body.notes ? requiredString(body.notes, 'notes', 500) : null
    }));
  }
  if ((params = matchPath(path, '/api/listings/:id/stop')) && method === 'POST') {
    requireRole(user, ['volunteer', 'coordinator', 'admin']);
    const body = await readJson(request);
    return json(await stopRescue(env.DB, params.id, user, requiredString(body.reason, 'reason', 500)));
  }
  if ((params = matchPath(path, '/api/listings/:id/log')) && method === 'GET') {
    requireRole(user, ['admin', 'coordinator', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer']);
    const listing = await getListing(env.DB, params.id);
    if (!(await visibleListing(env.DB, user, listing))) throw new ApiError(403, 'FORBIDDEN', 'Log is not visible to you.');
    const events = await all(env.DB, 'SELECT type, from_status, to_status, data_json, created_at FROM audit_events WHERE listing_id = ? ORDER BY created_at, id', params.id);
    const handover = await first(env.DB, 'SELECT * FROM handovers WHERE listing_id = ?', params.id);
    return json({ listingId: params.id, policyId: listing.policy_id, status: listing.status, events: events.map(e => ({ ...e, data: JSON.parse(e.data_json), data_json: undefined })), handover });
  }
  if ((params = matchPath(path, '/api/listings/:id/photos')) && method === 'GET') {
    requireRole(user, ['admin', 'coordinator', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer']);
    const listing = await getListing(env.DB, params.id);
    if (!(await visibleListing(env.DB, user, listing))) throw new ApiError(403, 'FORBIDDEN', 'Photos are not visible to you.');
    const photos = await all(env.DB,
      'SELECT id, mime_type, size_bytes, created_at FROM photos WHERE listing_id = ? ORDER BY created_at DESC LIMIT 10',
      listing.id);
    return json({ photos });
  }
  if ((params = matchPath(path, '/api/listings/:id/photos')) && method === 'POST') {
    requireRole(user, ['donor', 'donor_manager']);
    const listing = await getListing(env.DB, params.id);
    if (listing.donor_organization_id !== user.organization_id || listing.status !== 'draft') throw new ApiError(403, 'FORBIDDEN', 'Only a donor may upload to their draft.');
    if (!env.PHOTOS) throw new ApiError(503, 'STORAGE_UNAVAILABLE', 'Photo storage is not configured.');
    const mime = request.headers.get('content-type');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) throw new ApiError(415, 'INVALID_IMAGE_TYPE', 'Use JPEG, PNG, or WebP.');
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 5_000_000) throw new ApiError(413, 'INVALID_IMAGE_SIZE', 'Photo must be between 1 byte and 5 MB.');
    if (!imageSignatureMatches(bytes, mime)) throw new ApiError(415, 'INVALID_IMAGE_SIGNATURE', 'The file content does not match its image type.');
    const photoId = id();
    const key = `${listing.id}/${photoId}`;
    await env.PHOTOS.put(key, bytes, { httpMetadata: { contentType: mime } });
    try {
      await run(env.DB,
        'INSERT INTO photos (id, listing_id, object_key, mime_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        photoId, listing.id, key, mime, bytes.byteLength, user.id, nowIso()
      );
    } catch (error) {
      await env.PHOTOS.delete(key);
      throw error;
    }
    return json({ photoId, sizeBytes: bytes.byteLength }, 201);
  }
  if ((params = matchPath(path, '/api/photos/:id')) && method === 'GET') {
    requireRole(user, ['admin', 'coordinator', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer']);
    const photo = await first(env.DB, 'SELECT * FROM photos WHERE id = ?', params.id);
    if (!photo) throw new ApiError(404, 'NOT_FOUND', 'Photo not found.');
    const listing = await getListing(env.DB, photo.listing_id);
    if (!(await visibleListing(env.DB, user, listing))) throw new ApiError(403, 'FORBIDDEN', 'Photo is not visible to you.');
    const object = await env.PHOTOS.get(photo.object_key);
    if (!object) throw new ApiError(404, 'NOT_FOUND', 'Photo object not found.');
    return new Response(object.body, { headers: { 'content-type': photo.mime_type, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
  }
  if (path === '/api/offers' && method === 'GET') {
    requireRole(user, ['anchor', 'anchor_manager', 'volunteer', 'coordinator', 'admin']);
    const offers = await all(env.DB, `
      SELECT o.* FROM offers o WHERE o.status = 'pending'
        AND (o.target_user_id = ? OR o.target_organization_id = ?)
      ORDER BY o.created_at DESC LIMIT 100
    `, user.id, user.organization_id);
    return json({ offers });
  }
  if ((params = matchPath(path, '/api/offers/:id/accept')) && method === 'POST') {
    requireRole(user, ['anchor', 'anchor_manager', 'volunteer']);
    const offer = await first(env.DB, 'SELECT kind FROM offers WHERE id = ?', params.id);
    if (!offer) throw new ApiError(404, 'NOT_FOUND', 'Offer not found.');
    if (offer.kind === 'anchor') requireRole(user, ['anchor', 'anchor_manager']);
    else requireRole(user, ['volunteer']);
    return json(offer.kind === 'anchor'
      ? await acceptAnchorOffer(env.DB, params.id, user)
      : await acceptVolunteerOffer(env.DB, params.id, user));
  }
  if ((params = matchPath(path, '/api/offers/:id/decline')) && method === 'POST') {
    requireRole(user, ['anchor', 'anchor_manager', 'volunteer']);
    return json(await declineOffer(env.DB, params.id, user));
  }

  throw new ApiError(404, 'NOT_FOUND', 'Route not found.');
}

export default {
  async fetch(request, env) {
    try {
      return withCors(await handle(request, env), request, env);
    } catch (error) {
      if (!error?.status || error.status >= 500) console.error('Warmly API error', error);
      return withCors(errorResponse(error), request, env);
    }
  },
  async scheduled(_event, env) {
    if (!env.DB) throw new Error('Database binding is missing.');
    await processDueOffers(env.DB);
  }
};
