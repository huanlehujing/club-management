import { Errors } from "../errors.js";
import { writeAudit } from "../audit.js";
import { reviewRegistration } from "../services/registrations.js";
import { reviewClubRequest } from "../services/clubs.js";
import { updateActivity, createActivity, deleteActivity } from "../services/activities.js";
import { DEFAULT_PASSWORD } from "../services/accounts.js";
import { hashPassword } from "../security.js";

export function listPendingOps(db, status = "pending") {
  const clause = status === "all" ? "" : "WHERE status = ?";
  const params = status === "all" ? [] : [status];
  return db.prepare(`SELECT * FROM pending_ops ${clause} ORDER BY created_at DESC LIMIT 100`).all(...params).map((row) => ({
    id: row.id,
    action: row.action,
    params: JSON.parse(row.params),
    summary: row.summary,
    status: row.status,
    runId: row.run_id,
    decidedBy: row.decided_by,
    decidedAt: row.decided_at,
    executedAt: row.executed_at,
    result: row.result ? JSON.parse(row.result) : null,
    createdAt: row.created_at
  }));
}

async function executeOperation(db, config, actor, action, params) {
  switch (action) {
    case "review_registration": {
      const result = reviewRegistration(db, actor, Number(params.registrationId), params.decision);
      return { registrationId: Number(params.registrationId), ...result };
    }
    case "review_membership_request": {
      reviewClubRequest(db, actor, Number(params.requestId), params.decision);
      return { requestId: Number(params.requestId), decision: params.decision };
    }
    case "reset_account_password": {
      const accountId = Number(params.accountId);
      const account = db.prepare("SELECT id FROM accounts WHERE id = ?").get(accountId);
      if (!account) throw Errors.notFound("账号不存在");
      const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
      db.prepare("UPDATE accounts SET password_salt = ?, password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?").run(
        salt,
        hash,
        Date.now(),
        accountId
      );
      return { accountId, reset: true };
    }
    case "set_activity_status": {
      updateActivity(db, actor, Number(params.activityId), { status: params.status });
      return { activityId: Number(params.activityId), status: params.status };
    }
    case "set_checkin_staff": {
      updateActivity(db, actor, Number(params.activityId), { checkinStaffIds: params.accountIds });
      return { activityId: Number(params.activityId) };
    }
    case "set_archive_managers": {
      updateActivity(db, actor, Number(params.activityId), { archiveManagerIds: params.accountIds });
      return { activityId: Number(params.activityId) };
    }
    case "update_activity": {
      updateActivity(db, actor, Number(params.activityId), params.fields || {});
      return { activityId: Number(params.activityId) };
    }
    case "create_activity": {
      const activityId = createActivity(db, actor, params);
      return { activityId };
    }
    case "delete_activity": {
      await deleteActivity(db, config, actor, Number(params.activityId));
      return { activityId: Number(params.activityId), deleted: true };
    }
    default:
      throw Errors.validation(`未知操作：${action}`);
  }
}

export async function confirmPendingOp(db, config, actor, id, now = Date.now()) {
  const op = db.prepare("SELECT * FROM pending_ops WHERE id = ?").get(Number(id));
  if (!op) throw Errors.notFound("待确认操作不存在");
  if (op.status !== "pending") throw Errors.conflict("OP_ALREADY_DECIDED", "这条操作已经处理过了");
  const params = JSON.parse(op.params);
  const result = await executeOperation(db, config, actor, op.action, params);
  db.prepare("UPDATE pending_ops SET status = 'executed', decided_by = ?, decided_at = ?, executed_at = ?, result = ? WHERE id = ?").run(
    actor.id ?? null,
    now,
    now,
    JSON.stringify(result),
    op.id
  );
  writeAudit(db, {
    actorType: "ai_confirmed",
    actorId: actor.id ?? null,
    action: `confirmed:${op.action}`,
    target: `pending_op:${op.id}`,
    detail: { params }
  });
  return result;
}

export function rejectPendingOp(db, actor, id, now = Date.now()) {
  const op = db.prepare("SELECT * FROM pending_ops WHERE id = ?").get(Number(id));
  if (!op) throw Errors.notFound("待确认操作不存在");
  if (op.status !== "pending") throw Errors.conflict("OP_ALREADY_DECIDED", "这条操作已经处理过了");
  db.prepare("UPDATE pending_ops SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ?").run(actor.id ?? null, now, op.id);
  writeAudit(db, { actorType: "ai_confirmed", actorId: actor.id ?? null, action: `rejected:${op.action}`, target: `pending_op:${op.id}` });
}
