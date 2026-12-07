PRAGMA foreign_keys = ON;

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('donor', 'anchor', 'volunteer_group')),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'suspended')),
  zone TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  organization_id TEXT REFERENCES organizations(id),
  role TEXT NOT NULL CHECK (role IN ('admin', 'donor', 'donor_manager', 'anchor', 'anchor_manager', 'volunteer', 'coordinator')),
  display_name TEXT NOT NULL,
  phone TEXT,
  locale TEXT NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'si', 'ta')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL
);
CREATE INDEX users_organization_idx ON users(organization_id);

CREATE TABLE invitations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

CREATE TABLE policies (
  id TEXT PRIMARY KEY,
  version TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('demo', 'pilot')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'approved', 'retired')),
  ambient_limit_minutes INTEGER NOT NULL CHECK (ambient_limit_minutes > 0),
  hot_limit_minutes INTEGER NOT NULL CHECK (hot_limit_minutes > 0),
  chilled_limit_minutes INTEGER NOT NULL CHECK (chilled_limit_minutes > 0),
  minimum_hot_c REAL NOT NULL,
  maximum_chilled_c REAL NOT NULL,
  route_buffer_minutes INTEGER NOT NULL CHECK (route_buffer_minutes >= 0),
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX policies_scope_status_idx ON policies(scope, status);

CREATE TABLE anchor_profiles (
  organization_id TEXT PRIMARY KEY REFERENCES organizations(id),
  max_portions INTEGER NOT NULL CHECK (max_portions > 0),
  free_portions INTEGER NOT NULL CHECK (free_portions >= 0),
  cold_storage INTEGER NOT NULL DEFAULT 0 CHECK (cold_storage IN (0,1)),
  receives_until TEXT NOT NULL,
  allergens_excluded_json TEXT NOT NULL DEFAULT '[]',
  dietary_supported_json TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT NOT NULL
);

CREATE TABLE volunteer_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  available_until TEXT NOT NULL,
  max_kg REAL NOT NULL CHECK (max_kg > 0),
  zone TEXT NOT NULL,
  partner_user_id TEXT REFERENCES users(id),
  night_cutoff TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  completed_this_week INTEGER NOT NULL DEFAULT 0,
  acceptance_rate REAL NOT NULL DEFAULT 0.5 CHECK (acceptance_rate >= 0 AND acceptance_rate <= 1),
  updated_at TEXT NOT NULL
);

CREATE TABLE route_estimates (
  from_zone TEXT NOT NULL,
  to_zone TEXT NOT NULL,
  minutes INTEGER NOT NULL CHECK (minutes >= 0),
  source TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (from_zone, to_zone)
);

CREATE TABLE listings (
  id TEXT PRIMARY KEY,
  donor_organization_id TEXT NOT NULL REFERENCES organizations(id),
  created_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('draft','eligible','anchor_offered','volunteer_offered','assigned','pickup_pending','in_transit','received','closed','rejected_unsafe','expired','cancelled','incident')),
  version INTEGER NOT NULL DEFAULT 1,
  batch_reference TEXT NOT NULL,
  title TEXT NOT NULL,
  menu_source TEXT,
  portions INTEGER NOT NULL CHECK (portions > 0),
  estimated_kg REAL NOT NULL CHECK (estimated_kg > 0),
  off_heat_at TEXT NOT NULL,
  held_mode TEXT NOT NULL CHECK (held_mode IN ('ambient','hot','chilled')),
  measured_c REAL,
  previously_served INTEGER NOT NULL CHECK (previously_served IN (0,1)),
  allergens_json TEXT NOT NULL DEFAULT '[]',
  dietary_json TEXT NOT NULL DEFAULT '[]',
  dietary_source TEXT,
  pickup_zone TEXT NOT NULL,
  pickup_note TEXT,
  policy_id TEXT REFERENCES policies(id),
  deadline_at TEXT,
  anchor_organization_id TEXT REFERENCES organizations(id),
  volunteer_user_id TEXT REFERENCES users(id),
  partner_user_id TEXT REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX listings_status_deadline_idx ON listings(status, deadline_at);
CREATE INDEX listings_donor_idx ON listings(donor_organization_id, created_at);
CREATE UNIQUE INDEX listings_donor_batch_idx ON listings(donor_organization_id, batch_reference);

CREATE TABLE offers (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id),
  kind TEXT NOT NULL CHECK (kind IN ('anchor','volunteer')),
  target_organization_id TEXT REFERENCES organizations(id),
  target_user_id TEXT REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','declined','expired','cancelled')),
  score REAL,
  explanation_json TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  responded_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX offers_listing_idx ON offers(listing_id, kind, status);
CREATE INDEX offers_target_org_idx ON offers(target_organization_id, status);
CREATE INDEX offers_target_user_idx ON offers(target_user_id, status);

CREATE TABLE handovers (
  listing_id TEXT PRIMARY KEY REFERENCES listings(id),
  donor_user_id TEXT REFERENCES users(id),
  donor_confirmed_at TEXT,
  volunteer_user_id TEXT REFERENCES users(id),
  volunteer_confirmed_at TEXT,
  anchor_user_id TEXT REFERENCES users(id),
  received_at TEXT,
  received_portions INTEGER,
  handling_mode TEXT CHECK (handling_mode IN ('served','chilled','rejected')),
  handling_at TEXT,
  notes TEXT
);

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  listing_id TEXT NOT NULL REFERENCES listings(id),
  object_key TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  listing_id TEXT REFERENCES listings(id),
  actor_user_id TEXT REFERENCES users(id),
  type TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  data_json TEXT NOT NULL DEFAULT '{}',
  policy_id TEXT REFERENCES policies(id),
  created_at TEXT NOT NULL
);
CREATE INDEX audit_listing_idx ON audit_events(listing_id, created_at);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  listing_id TEXT REFERENCES listings(id),
  type TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app','sms')),
  status TEXT NOT NULL CHECK (status IN ('pending','sent','failed','read')),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX notifications_user_idx ON notifications(user_id, status, created_at);

CREATE TABLE demo_resets (
  id TEXT PRIMARY KEY,
  reset_at TEXT NOT NULL
);
