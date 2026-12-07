CREATE TABLE anchor_reservations (
  listing_id TEXT PRIMARY KEY REFERENCES listings(id),
  anchor_organization_id TEXT NOT NULL REFERENCES organizations(id),
  portions INTEGER NOT NULL CHECK (portions > 0),
  status TEXT NOT NULL CHECK (status IN ('reserved','released','consumed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX anchor_reservations_active_idx ON anchor_reservations(anchor_organization_id, status);

CREATE TRIGGER anchor_reservation_capacity
BEFORE INSERT ON anchor_reservations
WHEN NEW.status = 'reserved' AND (
  SELECT COALESCE(SUM(portions), 0) FROM anchor_reservations
  WHERE anchor_organization_id = NEW.anchor_organization_id AND status = 'reserved'
) + NEW.portions > (
  SELECT free_portions FROM anchor_profiles WHERE organization_id = NEW.anchor_organization_id
)
BEGIN
  SELECT RAISE(ABORT, 'anchor capacity exceeded');
END;
