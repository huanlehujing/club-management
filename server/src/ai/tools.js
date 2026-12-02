import { ApiError, Errors } from "../errors.js";
import { buildBusinessStats, buildPatrolSnapshot } from "../services/dashboard.js";
import { listBackups, lastBackupAt, schedulerHeartbeat } from "../services/backup.js";
import { maskStudentId } from "../services/accounts.js";

export const OPERATION_ACTIONS = [
  "review_registration",
  "review_membership_request",
  "reset_account_password",
  "set_activity_status",
  "set_checkin_staff",
  "set_archive_managers",
  "update_activity",
  "create_activity",
  "delete_activity"
];

export const TOOL_DEFS = [
  {
    type: "function",
    function: {
      name: "stats_overview",
      description: "查询系统业务概况：账号数、社团数、活动数、报名与签到统计、待审核数量。",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "list_activities",
      description: "按状态查询活动列表。status 可选 published、finished、archived 或 all。",
      parameters: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["published", "finished", "archived", "all"] },
          limit: { type: "integer", minimum: 1, maximum: 30 }
        },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_registrations",
      description: "查询某个活动的报名或请假名单。学号会打码显示。",
      parameters: {
        type: "object",
        properties: {
          activityId: { type: "integer" },
          type: { type: "string", enum: ["signup", "leave"] },
          status: { type: "string", enum: ["pending", "approved", "waitlisted", "rejected"] }
        },
        required: ["activityId"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_pending_reviews",
      description: "查询全部待处理事项：待审核入社申请、待审核报名、待处理请假。",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "list_alerts",
      description: "查询最近的系统告警。status 可选 open、resolved 或 all。",
      parameters: {
        type: "object",
        properties: { status: { type: "string", enum: ["open", "resolved", "all"] } },
        required: []
      }
    }
  },
  {
    type: "function",
    function: {
      name: "system_health",
      description: "查询系统健康情况：服务在线时长、AI 线路状态、最近备份、定时任务心跳。",
      parameters: { type: "object", properties: {}, required: [] }
    }
  },
  {
    type: "function",
    function: {
      name: "search_accounts",
      description: "按姓名或学号搜索账号，返回打码后的学号。最多返回 20 条。",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "propose_operation",
      description:
        "生成一条待确认的写操作，管理员确认后才会执行。action 必须是：review_registration（params: registrationId, decision=approve/reject）、review_membership_request（params: requestId, decision）、reset_account_password（params: accountId）、set_activity_status（params: activityId, status=finished/archived）、set_checkin_staff（params: activityId, accountIds 数组）、set_archive_managers（params: activityId, accountIds 数组）、update_activity（params: activityId, fields 对象）、create_activity（params: 活动字段对象）、delete_activity（params: activityId）。",
      parameters: {
        type: "object",
        properties: {
          action: { type: "string", enum: OPERATION_ACTIONS },
          params: { type: "object" },
          summary: { type: "string", description: "一句话描述这条操作做什么，给管理员确认时看" }
        },
        required: ["action", "params", "summary"]
      }
    }
  }
];

function requireInteger(value, label) {
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) throw Errors.validation(`${label}必须是正整数`);
  return number;
}

function runReadTool(db, config, name, args) {
  if (name === "stats_overview") {
    return { business: buildBusinessStats(db) };
  }
  if (name === "list_activities") {
    const status = ["published", "finished", "archived"].includes(args.status) ? args.status : "all";
    const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 30);
    const rows = status === "all"
      ? db.prepare("SELECT * FROM activities ORDER BY start_time DESC LIMIT ?").all(limit)
      : db.prepare("SELECT * FROM activities WHERE status = ? ORDER BY start_time DESC LIMIT ?").all(status, limit);
    return {
      activities: rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        startTime: row.start_time,
        endTime: row.end_time,
        location: row.location,
        approvedSignupCount: row.approved_signup_count,
        maxParticipants: row.max_participants
      }))
    };
  }
  if (name === "get_registrations") {
    const activityId = requireInteger(args.activityId, "activityId");
    const clauses = ["r.activity_id = ?"];
    const params = [activityId];
    if (["signup", "leave"].includes(args.type)) {
      clauses.push("r.type = ?");
      params.push(args.type);
    }
    if (["pending", "approved", "waitlisted", "rejected"].includes(args.status)) {
      clauses.push("r.status = ?");
      params.push(args.status);
    }
    const rows = db.prepare(
      `SELECT r.type, r.status, r.reason, r.submit_time, a.name, a.student_id
       FROM registrations r JOIN accounts a ON a.id = r.account_id
       WHERE ${clauses.join(" AND ")} ORDER BY r.submit_time LIMIT 100`
    ).all(...params);
    return {
      registrations: rows.map((row) => ({
        type: row.type,
        status: row.status,
        reason: row.reason,
        submitTime: row.submit_time,
        name: row.name,
        studentId: maskStudentId(row.student_id)
      }))
    };
  }
  if (name === "list_pending_reviews") {
    const membership = db.prepare(
      `SELECT r.id, r.submit_time, c.name AS club_name, a.name, a.student_id
       FROM membership_requests r JOIN clubs c ON c.id = r.club_id JOIN accounts a ON a.id = r.account_id
       WHERE r.status = 'pending' ORDER BY r.submit_time LIMIT 30`
    ).all();
    const signups = db.prepare(
      `SELECT r.id, r.submit_time, act.title, a.name, a.student_id
       FROM registrations r JOIN activities act ON act.id = r.activity_id JOIN accounts a ON a.id = r.account_id
       WHERE r.type = 'signup' AND r.status = 'pending' ORDER BY r.submit_time LIMIT 30`
    ).all();
    const leaves = db.prepare(
      `SELECT r.id, r.submit_time, r.reason, act.title, a.name, a.student_id
       FROM registrations r JOIN activities act ON act.id = r.activity_id JOIN accounts a ON a.id = r.account_id
       WHERE r.type = 'leave' AND r.status = 'pending' ORDER BY r.submit_time LIMIT 30`
    ).all();
    return {
      membershipRequests: membership.map((row) => ({ id: row.id, club: row.club_name, name: row.name, studentId: maskStudentId(row.student_id), submitTime: row.submit_time })),
      pendingSignups: signups.map((row) => ({ id: row.id, activity: row.title, name: row.name, studentId: maskStudentId(row.student_id), submitTime: row.submit_time })),
      pendingLeaves: leaves.map((row) => ({ id: row.id, activity: row.title, name: row.name, reason: row.reason, submitTime: row.submit_time }))
    };
  }
  if (name === "list_alerts") {
    const status = ["open", "resolved"].includes(args.status) ? args.status : null;
    const rows = status
      ? db.prepare("SELECT id, level, source, title, status, created_at FROM alerts WHERE status = ? ORDER BY created_at DESC LIMIT 10").all(status)
      : db.prepare("SELECT id, level, source, title, status, created_at FROM alerts ORDER BY created_at DESC LIMIT 10").all();
    return { alerts: rows.map((row) => ({ id: row.id, level: row.level, source: row.source, title: row.title, status: row.status, createdAt: row.created_at })) };
  }
  if (name === "system_health") {
    const snapshot = buildPatrolSnapshot(db, config);
    return {
      uptimeSeconds: snapshot.server.uptime_seconds,
      requests24h: snapshot.server.requests_last_24h,
      serverErrors24h: snapshot.server.server_errors_last_24h,
      aiLines: snapshot.ai_lines,
      lastBackupAt: lastBackupAt(db),
      backups: listBackups(db).slice(0, 3),
      schedulerHeartbeat: schedulerHeartbeat(db)
    };
  }
  if (name === "search_accounts") {
    const query = String(args.query ?? "").trim();
    if (!query) throw Errors.validation("搜索词不能为空");
    const rows = db.prepare(
      "SELECT id, name, student_id, class_name FROM accounts WHERE name LIKE ? OR student_id LIKE ? ORDER BY student_id LIMIT 20"
    ).all(`%${query}%`, `%${query}%`);
    return {
      accounts: rows.map((row) => ({ id: row.id, name: row.name, studentId: maskStudentId(row.student_id), className: row.class_name }))
    };
  }
  throw new ApiError("TOOL_NOT_FOUND", `未知工具：${name}`, 400);
}

export function executeTool(db, config, account, { name, args, runId = null }) {
  if (name === "propose_operation") {
    if (!OPERATION_ACTIONS.includes(args.action)) throw Errors.validation("写建议的动作不在允许清单内");
    if (!args.params || typeof args.params !== "object" || Array.isArray(args.params)) throw Errors.validation("params 必须是对象");
    const summary = String(args.summary ?? "").trim();
    if (!summary || summary.length > 200) throw Errors.validation("写建议需要 1 至 200 个字符的说明");
    const result = db.prepare("INSERT INTO pending_ops (action, params, summary, status, run_id, created_at) VALUES (?, ?, ?, 'pending', ?, ?)").run(
      args.action,
      JSON.stringify(args.params),
      summary,
      runId,
      Date.now()
    );
    return { pendingOpId: Number(result.lastInsertRowid), note: "已生成待确认操作，管理员确认后才会执行" };
  }
  return runReadTool(db, config, name, args || {});
}
