export function metricsMiddleware(db) {
  return (req, res, next) => {
    const startedAt = process.hrtime.bigint();
    res.on("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      db.prepare("INSERT INTO request_stats (method, path, status, duration_ms, created_at) VALUES (?, ?, ?, ?, ?)").run(
        req.method,
        req.path.slice(0, 160),
        res.statusCode,
        Math.round(durationMs),
        Date.now()
      );
    });
    next();
  };
}

export function collectWebStats(db, now = Date.now()) {
  const since = now - 24 * 60 * 60 * 1000;
  const totals = db.prepare(
    "SELECT COUNT(*) AS requests, SUM(CASE WHEN status >= 500 THEN 1 ELSE 0 END) AS errors, SUM(CASE WHEN status >= 400 AND status < 500 THEN 1 ELSE 0 END) AS client_errors FROM request_stats WHERE created_at >= ?"
  ).get(since);
  const slowest = db.prepare(
    `SELECT path, COUNT(*) AS calls, ROUND(AVG(duration_ms), 1) AS avg_ms, MAX(duration_ms) AS max_ms
     FROM request_stats
     WHERE created_at >= ?
       AND path NOT LIKE '%/test'
       AND path NOT LIKE '/api/health%'
       AND path NOT LIKE '/assets/%'
       AND path NOT LIKE '/api/admin/ai/patrol'
       AND path NOT LIKE '/api/admin/ai/chat'
     GROUP BY path ORDER BY avg_ms DESC LIMIT 5`
  ).all(since);
  const errorPaths = db.prepare(
    "SELECT path, COUNT(*) AS calls FROM request_stats WHERE created_at >= ? AND status >= 500 GROUP BY path ORDER BY calls DESC LIMIT 5"
  ).all(since);
  const activeSessions = db.prepare("SELECT COUNT(*) AS count FROM sessions WHERE expires_at > ?").get(now).count;
  return {
    requests24h: totals.requests || 0,
    serverErrors24h: totals.errors || 0,
    clientErrors24h: totals.client_errors || 0,
    slowestPaths: slowest,
    topErrorPaths: errorPaths,
    activeSessions
  };
}
