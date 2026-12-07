-- Illustrative demo policy only. Never use for live food handovers.
INSERT INTO policies (
  id, version, scope, status, ambient_limit_minutes, hot_limit_minutes,
  chilled_limit_minutes, minimum_hot_c, maximum_chilled_c,
  route_buffer_minutes, approved_by, approved_at, created_at
) VALUES (
  'demo-policy-v1', 'demo-illustrative-v1', 'demo', 'approved',
  120, 120, 120, 60, 4, 10,
  'Synthetic demo configuration', '2026-12-07T00:00:00.000Z', '2026-12-07T00:00:00.000Z'
);
