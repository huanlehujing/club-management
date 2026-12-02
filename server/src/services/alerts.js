export function createAlert(db, { level, source, title, body = "", relatedRunId = null }) {
  const now = Date.now();
  const result = db.prepare(
    "INSERT INTO alerts (level, source, title, body, status, related_run_id, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', ?, ?, ?)"
  ).run(level, source, title, body, relatedRunId, now, now);
  return Number(result.lastInsertRowid);
}

export function hasRecentAlert(db, { source, title, sinceMs }) {
  const row = db.prepare(
    "SELECT id FROM alerts WHERE source = ? AND title = ? AND created_at >= ? LIMIT 1"
  ).get(source, title, Date.now() - sinceMs);
  return Boolean(row);
}
