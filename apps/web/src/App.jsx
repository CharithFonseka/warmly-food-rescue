import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';

const foodImage = '/assets/food-trays.png';
const icons = { clock: '/assets/clock.svg', check: '/assets/check.svg', shield: '/assets/shield.svg' };
const actorLabels = { donor: 'Dilan · donor', anchor: 'Mrs. Perera · anchor', volunteer: 'Sachini · volunteer', coordinator: 'Nimal · coordinator' };
const stages = [
  { label: 'Kitchen checks', statuses: ['draft', 'eligible'] },
  { label: 'Anchor accepts', statuses: ['anchor_offered'] },
  { label: 'Squad accepts', statuses: ['volunteer_offered'] },
  { label: 'Pickup confirmed', statuses: ['pickup_pending', 'in_transit'] },
  { label: 'Received & logged', statuses: ['closed', 'incident', 'expired'] }
];

function getActorKey(user) {
  return user?.id === 'demo-dilan' ? 'donor' : user?.id === 'demo-perera' ? 'anchor' :
    user?.id === 'demo-sachini' ? 'volunteer' : user?.id === 'demo-nimal' ? 'coordinator' : null;
}

function defaultDraft() {
  const offHeat = new Date(Date.now() - 5 * 60_000);
  const localOffHeat = new Date(offHeat.getTime() - offHeat.getTimezoneOffset() * 60_000);
  return {
    batchReference: `DEMO-${Date.now()}`,
    title: 'Rice, dhal, chicken curry',
    menuSource: 'Tonight’s kitchen menu',
    portions: 30,
    estimatedKg: 12,
    offHeatAt: localOffHeat.toISOString().slice(0, 16),
    heldMode: 'hot',
    measuredC: 65,
    previouslyServed: false,
    allergens: ['milk'],
    dietary: ['halal'],
    dietarySource: 'Confirmed by the kitchen',
    pickupZone: 'hotel',
    pickupNote: 'Back gate'
  };
}

function draftFromListing(listing) {
  if (!listing) return defaultDraft();
  const date = new Date(listing.off_heat_at);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return {
    batchReference: listing.batch_reference,
    title: listing.title,
    menuSource: listing.menu_source ?? '',
    portions: listing.portions,
    estimatedKg: listing.estimated_kg,
    offHeatAt: local.toISOString().slice(0, 16),
    heldMode: listing.held_mode,
    measuredC: listing.measured_c ?? '',
    previouslyServed: Boolean(listing.previously_served),
    allergens: JSON.parse(listing.allergens_json ?? '[]'),
    dietary: JSON.parse(listing.dietary_json ?? '[]'),
    dietarySource: listing.dietary_source ?? '',
    pickupZone: listing.pickup_zone,
    pickupNote: listing.pickup_note ?? ''
  };
}

function remaining(deadline, now) {
  if (!deadline) return 'Window starts after checks';
  const minutes = Math.max(0, Math.floor((new Date(deadline).getTime() - now) / 60_000));
  return minutes > 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m left` : `${minutes} min left`;
}

function titleForStatus(status) {
  return ({ draft: 'Draft needs safety checks', eligible: 'Waiting for a safe match', anchor_offered: 'Sarana is reviewing the offer',
    volunteer_offered: 'The squad is reviewing the route', pickup_pending: 'Ready for two-sided pickup',
    in_transit: 'On the way to Sarana', closed: 'Rescue complete', incident: 'Rescue stopped for review', expired: 'Safe window ended' })[status] ?? status;
}

function Icon({ name }) {
  return <img className="icon" src={icons[name]} alt="" aria-hidden="true" />;
}

function Button({ children, kind = 'primary', disabled, onClick, type = 'button' }) {
  return <button className={`button button--${kind}`} type={type} disabled={disabled} onClick={onClick}>{children}</button>;
}

function WindowChip({ deadline, now }) {
  return <span className="window-chip"><Icon name="clock" size={16} />{remaining(deadline, now)}</span>;
}

function FoodHero({ dataSaver, deadline, now }) {
  return <div className={`food-hero ${dataSaver ? 'food-hero--text' : ''}`}>
    {!dataSaver && <img src={foodImage} alt="Three fictional trays of rice, chicken curry, and dhal" />}
    {dataSaver && <div className="food-hero__text">Rice · dhal · chicken curry</div>}
    {deadline && <div className="food-hero__chip"><WindowChip deadline={deadline} now={now} /></div>}
  </div>;
}

function Progress({ status }) {
  const current = Math.max(0, stages.findIndex((stage) => stage.statuses.includes(status)));
  return <ol className="progress" aria-label="Rescue progress">
    {stages.map((stage, index) => <li key={stage.label} className={index <= current ? 'progress__done' : ''}>
      <span className="progress__dot">{index < current ? '✓' : index + 1}</span><span>{stage.label}</span>
    </li>)}
  </ol>;
}

function ShellHeader({ actor, actors, onSwitch, busy, dataSaver, onDataSaver }) {
  return <header className="app-header">
    <div className="brand-line"><span className="brand-mark">w.</span><span className="brand">warmly</span><span className="demo-badge">FICTIONAL DEMO</span></div>
    <div className="header-tools">
      <label className="role-select"><span>View as</span><select value={actor ?? ''} disabled={busy} onChange={(event) => onSwitch(event.target.value)}>
        <option value="" disabled>Choose a role</option>
        {actors.map((item) => <option key={item.key} value={item.key}>{actorLabels[item.key] ?? item.name}</option>)}
      </select></label>
      <label className="data-saver"><input type="checkbox" checked={dataSaver} onChange={(event) => onDataSaver(event.target.checked)} /> Data saver</label>
    </div>
  </header>;
}

function RoleWelcome({ actors, onSwitch, busy }) {
  return <div className="welcome">
    <span className="eyebrow">ONE RESCUE · FOUR POINTS OF VIEW</span>
    <h1>Good food deserves a good next stop.</h1>
    <p>Follow one fictional batch from a hotel kitchen to Sarana Elders’ Home. Every action is saved by the demo API.</p>
    <div className="welcome__roles">
      {actors.map((item) => <button className="role-card" disabled={busy} key={item.key} onClick={() => onSwitch(item.key)}>
        <span className="role-card__label">{item.role}</span><strong>{item.name}</strong><small>{item.organization}</small><span className="role-card__arrow">→</span>
      </button>)}
    </div>
    <p className="fine-print">Start as Dilan to create a new rescue. No real food, people, or messages are involved.</p>
  </div>;
}

function DonorForm({ busy, onSubmit, onCancel, dataSaver, existingDraft }) {
  const [draft, setDraft] = useState(() => draftFromListing(existingDraft));
  const [confirmed, setConfirmed] = useState(false);
  const [photo, setPhoto] = useState(null);
  const change = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const toggle = (key, value) => setDraft((current) => ({ ...current, [key]: current[key].includes(value)
    ? current[key].filter((item) => item !== value) : [...current[key], value] }));
  const submit = (event) => {
    event.preventDefault();
    if (!confirmed) return;
    onSubmit({ ...draft, portions: Number(draft.portions), estimatedKg: Number(draft.estimatedKg),
      measuredC: draft.heldMode === 'ambient' ? null : Number(draft.measuredC),
      offHeatAt: new Date(draft.offHeatAt).toISOString() }, photo);
  };
  return <form onSubmit={submit} className="form-stack">
    <div className="step-line"><span className="step-line__active" /><span className="step-line__active" /><span /></div>
    <p className="caption">{existingDraft ? 'Saved draft · correct the details and retry' : 'Kitchen draft · confirm every field before listing'}</p>
    <FoodHero dataSaver={dataSaver} />
    <section className="card form-card">
      <label>What is in the trays?<input value={draft.title} maxLength={150} onChange={(e) => change('title', e.target.value)} required /></label>
      <label>Menu or recipe source<input value={draft.menuSource} onChange={(e) => change('menuSource', e.target.value)} required /></label>
      <div className="field-grid"><label>Portions<input type="number" min="1" max="100000" value={draft.portions} onChange={(e) => change('portions', e.target.value)} required /></label>
        <label>Estimated kg<input type="number" min="0.1" step="0.1" value={draft.estimatedKg} onChange={(e) => change('estimatedKg', e.target.value)} required /></label></div>
    </section>
    <section className="form-section"><h2>Allergens in any tray</h2><div className="chips">
      {['milk', 'nuts', 'egg', 'fish', 'wheat'].map((item) => <button type="button" key={item} aria-pressed={draft.allergens.includes(item)} className={`chip ${draft.allergens.includes(item) ? 'chip--active' : ''}`} onClick={() => toggle('allergens', item)}>{draft.allergens.includes(item) && <Icon name="check" size={14} />}{item}</button>)}
    </div><p className="helper">Allergen tags come from the kitchen recipe, never the photo.</p></section>
    <section className="form-section"><h2>Kitchen confirmation</h2>
      <div className="choice-row"><label className="choice"><input type="checkbox" checked={draft.dietary.includes('halal')} onChange={() => toggle('dietary', 'halal')} /> Halal confirmed</label>
        <label className="choice"><input type="checkbox" checked={draft.dietary.includes('vegetarian')} onChange={() => toggle('dietary', 'vegetarian')} /> Vegetarian confirmed</label></div>
      <label>Dietary evidence source<input value={draft.dietarySource} onChange={(e) => change('dietarySource', e.target.value)} required /></label>
      <label>Photo of the trays (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} /></label>
      <p className="helper">The food image above is part of the fictional Figma design. Uploaded photos are private to this demo rescue.</p>
    </section>
    <section className="form-section"><h2>Safety taps</h2>
      <label>When did it come off the heat?<input type="datetime-local" value={draft.offHeatAt} onChange={(e) => change('offHeatAt', e.target.value)} required /></label>
      <fieldset><legend>How was it kept?</legend><div className="choice-row">
        {['hot', 'chilled', 'ambient'].map((mode) => <label className={`option-card ${draft.heldMode === mode ? 'option-card--selected' : ''}`} key={mode}>
          <input type="radio" name="heldMode" checked={draft.heldMode === mode} onChange={() => change('heldMode', mode)} />{mode}
        </label>)}
      </div></fieldset>
      {draft.heldMode !== 'ambient' && <label>Measured temperature (°C)<input type="number" step="0.1" value={draft.measuredC} onChange={(e) => change('measuredC', e.target.value)} required /></label>}
      <label className="check-row"><input type="checkbox" checked={draft.previouslyServed} onChange={(e) => change('previouslyServed', e.target.checked)} /> Food was previously served or exposed</label>
      <label>Pickup note<input value={draft.pickupNote} onChange={(e) => change('pickupNote', e.target.value)} /></label>
      <label className="check-row"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I checked the food, menu, portions, and handling details.</label>
    </section>
    <Button type="submit" disabled={busy || !confirmed}>{busy ? 'Checking…' : existingDraft ? 'Save corrections and retry' : 'Start the safe window'}</Button>
    {onCancel && <Button kind="quiet" onClick={onCancel}>Back to rescue</Button>}
  </form>;
}

function RescueCard({ listing, now, dataSaver }) {
  return <section className="card rescue-card">
    <FoodHero dataSaver={dataSaver} deadline={listing.deadline_at} now={now} />
    <div className="rescue-card__body"><h2>{listing.portions} portions of {listing.title.toLowerCase()}</h2>
      <p>Kollupitiya Hotel → Sarana Elders’ Home</p>
      <div className="route"><div><span className="route__dot route__dot--pickup" /><strong>Pickup · {listing.pickup_note || 'hotel kitchen'}</strong><span>Hotel</span></div>
        <div><span className="route__dot route__dot--drop" /><strong>Drop-off · Sarana Elders’ Home</strong><span>Wellawatte</span></div></div>
      <div className="chips"><span className="tag tag--safe">Kitchen confirmed</span><span className="tag">{listing.estimated_kg} kg</span>
        {(listing.allergens ?? []).map((item) => <span className="tag" key={item}>Contains {item}</span>)}</div>
    </div>
  </section>;
}

function OfferPanel({ offer, kind, busy, onAccept, onDecline }) {
  let ranking = [];
  try { ranking = JSON.parse(offer.explanation_json); } catch { /* stored explanation is optional to display */ }
  const winner = ranking.find((candidate) => candidate.eligible && (candidate.organizationId === offer.target_organization_id || candidate.userId === offer.target_user_id));
  return <section className="offer-panel">
    <span className="eyebrow">{kind === 'anchor' ? 'SARANA · RECEIVING OFFER' : 'TUESDAY NIGHT SQUAD · TONIGHT’S OFFER'}</span>
    <h2>{kind === 'anchor' ? 'Can you receive this food?' : 'One rescue on your way home'}</h2>
    <p>{kind === 'anchor' ? 'Capacity and dietary constraints passed the demo rules.' : 'Take the batch with Ishara before the safe window closes.'}</p>
    <div className="match-reason"><small>Why this match</small><span>{kind === 'anchor'
      ? `Your receiving profile fits ${winner?.travelMinutes ?? 'the'} minute route and this batch’s dietary tags.`
      : `Your paired squad is available. The saved route estimate and deadline passed the hard checks.`}</span></div>
    <div className="action-row"><Button kind="secondary" disabled={busy} onClick={onDecline}>Skip</Button><Button disabled={busy} onClick={onAccept}>{kind === 'anchor' ? 'Accept for Sarana' : 'Take it with Ishara'}</Button></div>
  </section>;
}

function ReceiptForm({ listing, busy, onSubmit }) {
  const [portions, setPortions] = useState(listing.portions);
  const [mode, setMode] = useState('chilled');
  const [cooling, setCooling] = useState(false);
  const [storage, setStorage] = useState(false);
  const ready = mode === 'served' || mode === 'rejected' || (cooling && storage);
  return <section className="receipt-form"><h2>{listing.portions} portions are here</h2><p>Confirm what arrived and what Sarana did with it.</p>
    <div className="choice-row"><label className={`option-card ${mode === 'served' ? 'option-card--selected' : ''}`}><input type="radio" name="mode" checked={mode === 'served'} onChange={() => setMode('served')} />Serve now</label>
      <label className={`option-card ${mode === 'chilled' ? 'option-card--selected' : ''}`}><input type="radio" name="mode" checked={mode === 'chilled'} onChange={() => setMode('chilled')} />Chill for breakfast</label>
      <label className={`option-card ${mode === 'rejected' ? 'option-card--selected' : ''}`}><input type="radio" name="mode" checked={mode === 'rejected'} onChange={() => setMode('rejected')} />Reject safely</label></div>
    <label>Portions received<input type="number" min="1" max="100000" value={portions} onChange={(e) => setPortions(e.target.value)} /></label>
    {mode === 'chilled' && <><label className="check-row"><input type="checkbox" checked={cooling} onChange={(e) => setCooling(e.target.checked)} /> Spread in shallow trays to cool</label>
      <label className="check-row"><input type="checkbox" checked={storage} onChange={(e) => setStorage(e.target.checked)} /> Placed in the fridge</label></>}
    <div className="safety-note"><Icon name="shield" size={22} /><span>Dietary and allergen claims were confirmed by the kitchen. This log records actions; it does not certify safety.</span></div>
    <Button disabled={busy || !ready} onClick={() => onSubmit(Number(portions), mode)}>{busy ? 'Recording…' : 'Record receipt'}</Button>
  </section>;
}

function SafetyLog({ listing, log, onBack }) {
  const labels = {
    'listing.created': 'Kitchen draft created', 'listing.published': 'Safety window started',
    'anchor.offered': 'Offered to Sarana', 'anchor.accepted': 'Sarana accepted',
    'volunteer.offered': 'Offered to Tuesday Night Squad', 'volunteer.accepted': 'Sachini and Ishara accepted',
    'pickup.donor.confirmed': 'Donor confirmed handover', 'pickup.volunteer.confirmed': 'Volunteer confirmed pickup',
    'pickup.complete': 'On the road to Sarana', 'anchor.received': 'Received by Sarana',
    'rescue.stopped': 'Rescue stopped for review', 'listing.deadline_reached': 'Safe window ended'
  };
  return <div className="safety-log"><button className="back-link" onClick={onBack}>← Back</button><span className="eyebrow">AUDITABLE JOURNEY</span>
    <h1>Safety Log</h1><h2>{listing.portions} portions · {titleForStatus(listing.status).toLowerCase()}</h2>
    <div className="safety-note safety-note--green"><Icon name="shield" size={24} /><span>Every time and action below comes from the demo API. This is a record, not a food safety certificate.</span></div>
    <ol className="timeline">{(log?.events ?? []).map((event, index) => <li key={`${event.type}-${index}`}>
      <span className="timeline__check"><Icon name="check" size={14} /></span><div><strong>{labels[event.type] ?? event.type.replaceAll('.', ' ')}</strong>
        <small>{new Date(event.created_at).toLocaleString('en-LK', { dateStyle: 'medium', timeStyle: 'short' })}</small></div></li>)}</ol>
    {log?.handover && <div className="card detail-card"><strong>Handover</strong>
      <p>Donor: {log.handover.donor_confirmed_at ? 'confirmed' : 'waiting'} · Volunteer: {log.handover.volunteer_confirmed_at ? 'confirmed' : 'waiting'}</p>
      {log.handover.received_at && <p>Received: {log.handover.received_portions} portions · {log.handover.handling_mode}</p>}</div>}
    <Button kind="secondary" onClick={() => window.print()}>Print or save as PDF</Button>
  </div>;
}

export default function App() {
  const [actors, setActors] = useState([]);
  const [actor, setActor] = useState(null);
  const [listings, setListings] = useState([]);
  const [offers, setOffers] = useState([]);
  const [listingId, setListingId] = useState(localStorage.getItem('warmly-demo-listing'));
  const [log, setLog] = useState(null);
  const [screen, setScreen] = useState('journey');
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [dataSaver, setDataSaver] = useState(() => localStorage.getItem('warmly-data-saver') === 'on');
  const [now, setNow] = useState(Date.now());

  const loadData = useCallback(async (actorKey) => {
    const [listingResult, offerResult] = await Promise.all([
      api('/listings'), ['anchor', 'volunteer'].includes(actorKey) ? api('/offers') : Promise.resolve({ offers: [] })
    ]);
    const nextListings = listingResult.listings ?? [];
    const nextOffers = offerResult.offers ?? [];
    setListings(nextListings);
    setOffers(nextOffers);
    const saved = localStorage.getItem('warmly-demo-listing');
    const selected = nextListings.find((item) => item.id === nextOffers[0]?.listing_id) ??
      nextListings.find((item) => item.id === saved) ?? nextListings[0] ?? null;
    setListingId(selected?.id ?? null);
    if (selected) {
      localStorage.setItem('warmly-demo-listing', selected.id);
      const result = await api(`/listings/${selected.id}/log`);
      setLog(result);
    } else setLog(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const actorList = await api('/demo/actors');
        if (active) setActors(actorList.actors);
        const me = await api('/auth/me').catch(() => null);
        const key = getActorKey(me?.user);
        if (active && key) { setActor(key); await loadData(key); }
      } catch (err) { if (active) setError(err.message); }
    })();
    return () => { active = false; };
  }, [loadData]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => { localStorage.setItem('warmly-data-saver', dataSaver ? 'on' : 'off'); }, [dataSaver]);

  const selected = listings.find((item) => item.id === listingId) ?? null;
  const offer = offers.find((item) => item.listing_id === selected?.id) ?? offers[0] ?? null;

  async function switchActor(key) {
    setBusy(true); setError(''); setNotice(''); setScreen('journey'); setShowForm(false);
    try { await api('/demo/login', { method: 'POST', body: { actor: key } }); setActor(key); await loadData(key); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function perform(work, message) {
    setBusy(true); setError(''); setNotice('');
    try { await work(); await loadData(actor); if (message) setNotice(message); }
    catch (err) { setError(err.message); await loadData(actor).catch(() => {}); }
    finally { setBusy(false); }
  }

  async function createRescue(draft, photo) {
    await perform(async () => {
      const currentDraftId = selected?.status === 'draft' && !showForm ? selected.id : null;
      const created = currentDraftId
        ? await api(`/listings/${currentDraftId}`, { method: 'PATCH', body: draft })
        : await api('/listings', { method: 'POST', body: draft });
      localStorage.setItem('warmly-demo-listing', created.listingId);
      if (photo) {
        const upload = await fetch(`/api/listings/${created.listingId}/photos`, { method: 'POST', credentials: 'include',
          headers: { 'content-type': photo.type }, body: photo });
        if (!upload.ok) { const payload = await upload.json(); throw new Error(payload.error?.message ?? 'Photo upload failed.'); }
      }
      await api(`/listings/${created.listingId}/publish`, { method: 'POST' });
      setShowForm(false);
    }, 'Safety checks passed. Matching has started.');
  }

  function roleAction(key, label) { return <Button kind="secondary" disabled={busy} onClick={() => switchActor(key)}>{label} →</Button>; }

  function journey() {
    if (actor === 'donor' && (showForm || !selected || selected.status === 'draft')) {
      return <DonorForm key={showForm ? 'new' : selected?.id ?? 'initial'} busy={busy} onSubmit={createRescue} dataSaver={dataSaver}
        existingDraft={!showForm && selected?.status === 'draft' ? selected : null}
        onCancel={showForm ? () => setShowForm(false) : null} />;
    }
    if (!selected) return <div className="empty-state"><h2>No rescue yet</h2><p>Start as Dilan to create a fictional kitchen listing.</p>{roleAction('donor', 'Continue as donor')}</div>;
    return <div className="journey">
      <div className="greeting"><span className="eyebrow">{actor === 'volunteer' ? 'GOOD EVENING, SACHINI' : actor === 'anchor' ? 'HELLO, MRS. PERERA' : actor === 'coordinator' ? 'COORDINATOR VIEW' : 'KITCHEN UPDATE'}</span>
        <h1>{actor === 'volunteer' && offer ? 'One rescue on your way home' : titleForStatus(selected.status)}</h1></div>
      <RescueCard listing={{ ...selected, allergens: JSON.parse(selected.allergens_json ?? '[]') }} now={now} dataSaver={dataSaver} />
      {offer && <OfferPanel offer={offer} kind={offer.kind} busy={busy}
        onAccept={() => perform(() => api(`/offers/${offer.id}/accept`, { method: 'POST' }), 'Offer accepted.')}
        onDecline={() => perform(() => api(`/offers/${offer.id}/decline`, { method: 'POST' }), 'Offer skipped. The next eligible match is being checked.')} />}
      {!offer && actor === 'anchor' && selected.status === 'in_transit' && <ReceiptForm listing={selected} busy={busy}
        onSubmit={(portions, mode) => perform(() => api(`/listings/${selected.id}/receipt`, { method: 'POST',
          body: { receivedPortions: portions, handlingMode: mode, notes: 'Recorded in fictional judge demo' } }), 'Receipt recorded in the Safety Log.')} />}
      {!offer && actor === 'volunteer' && selected.status === 'pickup_pending' && <Button disabled={busy} onClick={() => perform(() => api(`/listings/${selected.id}/pickup/volunteer`, { method: 'POST' }), 'Your pickup confirmation was recorded.')}>Confirm I collected the trays</Button>}
      {!offer && actor === 'donor' && selected.status === 'pickup_pending' && <Button disabled={busy} onClick={() => perform(() => api(`/listings/${selected.id}/pickup/donor`, { method: 'POST' }), 'Kitchen handover confirmation was recorded.')}>Confirm I handed over the trays</Button>}
      {actor === 'coordinator' && ['eligible', 'volunteer_offered'].includes(selected.status) && <Button kind="secondary" disabled={busy} onClick={() => perform(() => api(`/listings/${selected.id}/match`, { method: 'POST' }), 'Matching checked again.')}>Retry safe matching</Button>}
      {actor === 'volunteer' && ['pickup_pending', 'in_transit'].includes(selected.status) && <Button kind="danger" disabled={busy} onClick={() => perform(() => api(`/listings/${selected.id}/stop`, { method: 'POST', body: { reason: 'Volunteer reported a safety concern in the demo' } }), 'Rescue stopped for review.')}>Stop safely</Button>}
      <section className="card status-card"><div className="status-card__heading"><Icon name="shield" size={22} /><h2>Where we are now</h2></div><Progress status={selected.status} />
        {actor === 'donor' && selected.status === 'anchor_offered' && roleAction('anchor', 'See Sarana’s offer')}
        {actor === 'anchor' && selected.status === 'volunteer_offered' && roleAction('volunteer', 'See Sachini’s offer')}
        {actor === 'volunteer' && selected.status === 'pickup_pending' && roleAction('donor', 'Confirm as donor too')}
        {actor === 'donor' && selected.status === 'pickup_pending' && roleAction('volunteer', 'Confirm as volunteer too')}
        {actor === 'donor' && selected.status === 'in_transit' && roleAction('anchor', 'Record Sarana’s receipt')}
        {actor === 'volunteer' && selected.status === 'in_transit' && roleAction('anchor', 'Record Sarana’s receipt')}
        {selected.status === 'closed' && <Button kind="secondary" onClick={() => setScreen('log')}>Open completed Safety Log</Button>}
      </section>
      {actor === 'donor' && <Button kind="quiet" onClick={() => { setShowForm(true); setNotice(''); }}>Start another fictional rescue</Button>}
      {actor === 'coordinator' && listings.length > 1 && <section className="card other-listings"><h2>Recent rescues</h2>{listings.slice(0, 8).map((item) => <button key={item.id} onClick={() => { setListingId(item.id); localStorage.setItem('warmly-demo-listing', item.id); api(`/listings/${item.id}/log`).then(setLog); }}><strong>{item.title}</strong><span>{item.status.replaceAll('_', ' ')}</span></button>)}</section>}
    </div>;
  }

  return <div className="site-shell"><aside className="story-panel"><div className="story-panel__inner"><span className="eyebrow">NEXUS 2026 · PIXORA</span><h2>One rescue,<br />together.</h2><p>Follow a real workflow using fictional data. Hard safety rules decide eligibility; people confirm each handover.</p>
      <div className="story-panel__divider" /><div className="story-panel__meta"><span>01</span><div><strong>Create</strong><small>Kitchen checks and menu facts</small></div></div>
      <div className="story-panel__meta"><span>02</span><div><strong>Match</strong><small>Anchor and paired squad</small></div></div>
      <div className="story-panel__meta"><span>03</span><div><strong>Complete</strong><small>Two-sided pickup and receipt</small></div></div>
      <div className="story-panel__foot">Demo policy is illustrative. No real food is handled.</div></div></aside>
    <main className="phone-wrap"><div className="phone">
      <ShellHeader actor={actor} actors={actors} onSwitch={switchActor} busy={busy} dataSaver={dataSaver} onDataSaver={setDataSaver} />
      <div className="phone__content">
        {error && <div className="alert alert--error" role="alert"><strong>Could not continue</strong><span>{error}</span></div>}
        {notice && <div className="alert alert--success" role="status"><Icon name="check" size={16} /><span>{notice}</span></div>}
        {!actor ? <RoleWelcome actors={actors} onSwitch={switchActor} busy={busy} /> :
          screen === 'log' && selected ? <SafetyLog listing={selected} log={log} onBack={() => setScreen('journey')} /> : journey()}
      </div>
      {actor && <nav className="bottom-nav" aria-label="Demo navigation"><button className={screen === 'journey' ? 'active' : ''} onClick={() => setScreen('journey')}>Tonight</button>
        <button className={screen === 'log' ? 'active' : ''} disabled={!selected} onClick={() => setScreen('log')}>Safety Log</button>
        <button onClick={() => loadData(actor).then(() => setNotice('Latest demo state loaded.')).catch((err) => setError(err.message))}>Refresh</button></nav>}
    </div></main></div>;
}
