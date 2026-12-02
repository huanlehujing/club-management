import { collectWebStats } from "../metrics.js";
import { lastBackupAt, listBackups, schedulerHeartbeat } from "./backup.js";
import { isWechatConfigured } from "./wechat.js";

function dayStart(ms) {
  const date = new Date(ms);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function aiLineSummary(db, line, todayStart) {
  const today = db.prepare(
    "SELECT COUNT(*) AS calls, COALESCE(SUM(input_tokens),0) AS input_tokens, COALESCE(SUM(output_tokens),0) AS output_tokens FROM ai_runs WHERE line_id = ? AND status = 'ok' AND created_at >= ?"
  ).get(line.id, todayStart);
  const costToday = (today.input_tokens / 1e6) * line.price_input_per_million + (today.output_tokens / 1e6) * line.price_output_per_million;
  const costTotal = (line.total_input_tokens / 1e6) * line.price_input_per_million + (line.total_output_tokens / 1e6) * line.price_output_per_million;
  return {
    id: line.id,
    name: line.name,
    model: line.model,
    priority: line.priority,
    enabled: Boolean(line.enabled),
    state: line.state,
    cooldownUntil: line.cooldown_until,
    consecutiveFailures: line.consecutive_failures,
    lastError: line.last_error,
    apiKeyHint: line.api_key_hint,
    todayCalls: today.calls,
    todayInputTokens: today.input_tokens,
    todayOutputTokens: today.output_tokens,
    costToday: Math.round(costToday * 10000) / 10000,
    costTotal: Math.round(costTotal * 10000) / 10000
  };
}

export function buildBusinessStats(db, now = Date.now()) {
  const count = (sql, ...params) => db.prepare(sql).get(...params).c;
  return {
    accounts: count("SELECT COUNT(*) AS c FROM accounts"),
    clubs: count("SELECT COUNT(*) AS c FROM clubs WHERE status = 'active'"),
    activities: {
      published: count("SELECT COUNT(*) AS c FROM activities WHERE status = 'published'"),
      finished: count("SELECT COUNT(*) AS c FROM activities WHERE status = 'finished'"),
      archived: count("SELECT COUNT(*) AS c FROM activities WHERE status = 'archived'")
    },
    registrations: {
      approved: count("SELECT COUNT(*) AS c FROM registrations WHERE type = 'signup' AND status = 'approved'"),
      pending: count("SELECT COUNT(*) AS c FROM registrations WHERE type = 'signup' AND status = 'pending'"),
      waitlisted: count("SELECT COUNT(*) AS c FROM registrations WHERE type = 'signup' AND status = 'waitlisted'"),
      leavesPending: count("SELECT COUNT(*) AS c FROM registrations WHERE type = 'leave' AND status = 'pending'")
    },
    attendance: count("SELECT COUNT(*) AS c FROM attendance"),
    pendingMembershipRequests: count("SELECT COUNT(*) AS c FROM membership_requests WHERE status = 'pending'")
  };
}

export function buildUpcomingActivities(db, now = Date.now(), hours = 48) {
  return db.prepare(
    "SELECT id, title, start_time, approved_signup_count, max_participants FROM activities WHERE status = 'published' AND start_time > ? AND start_time <= ? ORDER BY start_time"
  ).all(now, now + hours * 60 * 60 * 1000).map((row) => ({
    id: row.id,
    title: row.title,
    startTime: row.start_time,
    approved: row.approved_signup_count,
    maxParticipants: row.max_participants
  }));
}

export function buildDashboard(db, config, now = Date.now()) {
  const todayStart = dayStart(now);
  const lines = db.prepare("SELECT * FROM ai_lines ORDER BY priority, id").all();
  const openAlerts = db.prepare("SELECT COUNT(*) AS c FROM alerts WHERE status != 'resolved'").get().c;
  const alertsByLevel = db.prepare(
    "SELECT level, COUNT(*) AS c FROM alerts WHERE status != 'resolved' GROUP BY level"
  ).all();
  return {
    web: {
      ...collectWebStats(db, now),
      uptimeSeconds: Math.floor(process.uptime()),
      schedulerHeartbeat: schedulerHeartbeat(db)
    },
    ai: {
      lines: lines.map((line) => aiLineSummary(db, line, todayStart)),
      runsToday: db.prepare("SELECT COUNT(*) AS c FROM ai_runs WHERE created_at >= ?").get(todayStart).c,
      failuresToday: db.prepare("SELECT COUNT(*) AS c FROM ai_runs WHERE created_at >= ? AND status = 'error'").get(todayStart).c,
      pendingOps: db.prepare("SELECT COUNT(*) AS c FROM pending_ops WHERE status = 'pending'").get().c
    },
    business: buildBusinessStats(db, now),
    backups: {
      lastBackupAt: lastBackupAt(db),
      items: listBackups(db).slice(0, 7)
    },
    alerts: {
      openCount: openAlerts,
      byLevel: Object.fromEntries(alertsByLevel.map((row) => [row.level, row.c])),
      latest: db.prepare("SELECT id, level, source, title, status, created_at FROM alerts WHERE status != 'resolved' ORDER BY created_at DESC LIMIT 10").all()
    },
    upcoming: buildUpcomingActivities(db, now),
    flags: {
      wechatConfigured: isWechatConfigured(config),
      subscribeTemplateConfigured: Boolean(config.subscribeTemplateId)
    }
  };
}

export function buildPatrolSnapshot(db, config, now = Date.now()) {
  const dashboard = buildDashboard(db, config, now);
  const errorTop = dashboard.web.topErrorPaths.map((row) => `${row.path}（${row.calls} 次）`);
  return {
    server: {
      uptime_seconds: dashboard.web.uptimeSeconds,
      requests_last_24h: dashboard.web.requests24h,
      server_errors_last_24h: dashboard.web.serverErrors24h,
      client_errors_last_24h: dashboard.web.clientErrors24h,
      slowest_paths: dashboard.web.slowestPaths.map((row) => `${row.path} 平均 ${row.avg_ms}ms`),
      error_paths: errorTop,
      active_sessions: dashboard.web.activeSessions,
      scheduler_last_beat: dashboard.web.schedulerHeartbeat
    },
    ai_lines: dashboard.ai.lines.map((line) => ({
      name: line.name,
      model: line.model,
      state: line.state,
      cooldown_until: line.cooldownUntil,
      consecutive_failures: line.consecutiveFailures,
      last_error: line.lastError,
      today_calls: line.todayCalls,
      cost_today: line.costToday
    })),
    backup: {
      last_backup_at: dashboard.backups.lastBackupAt,
      count: dashboard.backups.items.length
    },
    business: dashboard.business,
    activities: dashboard.upcoming.map((activity) => ({
      title: activity.title,
      start_time: activity.startTime,
      approved: activity.approved,
      max: activity.maxParticipants
    })),
    alerts: dashboard.alerts.latest.map((alert) => ({
      level: alert.level,
      title: alert.title,
      created_at: alert.created_at
    })),
    flags: dashboard.flags
  };
}
