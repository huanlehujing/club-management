export function writeAudit(db, { actorType, actorId = null, action, target = "", detail = null }) {
  db.prepare(
    "INSERT INTO audit_logs (actor_type, actor_id, action, target, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(actorType, actorId === null ? null : String(actorId), action, target, detail === null ? null : JSON.stringify(detail), Date.now());
}
