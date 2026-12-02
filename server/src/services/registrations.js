import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { ApiError, Errors } from "../errors.js";
import { withTransaction } from "../db.js";
import { writeAudit } from "../audit.js";
import { assertCanManageActivity, getActivityRow } from "./activities.js";

export function getSignupRow(db, activityId, accountId) {
  return db.prepare("SELECT * FROM registrations WHERE activity_id = ? AND account_id = ? AND type = 'signup'").get(activityId, accountId) || null;
}

export function getLeaveRow(db, activityId, accountId) {
  return db.prepare("SELECT * FROM registrations WHERE activity_id = ? AND account_id = ? AND type = 'leave'").get(activityId, accountId) || null;
}

export function signupActivity(db, account, activityId, now = Date.now()) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  if (row.status !== "published") throw new ApiError("SIGNUP_CLOSED", "活动当前不接受报名", 409);
  if (now > row.registration_deadline) throw new ApiError("DEADLINE_PASSED", "报名已截止", 409);
  if (getSignupRow(db, activityId, account.id)) throw new ApiError("ALREADY_SIGNED_UP", "你已经报名过这个活动", 409);
  return withTransaction(db, () => {
    const fresh = getActivityRow(db, activityId);
    if (fresh.approved_signup_count >= fresh.max_participants) {
      throw new ApiError("ACTIVITY_FULL", "正式名额已满，本次报名未受理", 409);
    }
    const status = fresh.need_approval ? "pending" : "approved";
    if (status === "approved") {
      db.prepare("UPDATE activities SET approved_signup_count = approved_signup_count + 1, updated_at = ? WHERE id = ?").run(now, activityId);
    }
    const result = db.prepare("INSERT INTO registrations (activity_id, account_id, type, status, submit_time) VALUES (?, ?, 'signup', ?, ?)").run(
      activityId,
      account.id,
      status,
      now
    );
    return { registrationId: Number(result.lastInsertRowid), status };
  });
}

export function submitLeave(db, account, activityId, reason, now = Date.now()) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  if (now > row.end_time) throw new ApiError("ACTIVITY_ENDED", "活动已结束，不能再提交请假", 409);
  const signup = getSignupRow(db, activityId, account.id);
  if (!signup || signup.status === "rejected") throw new ApiError("NOT_SIGNED_UP", "只有已报名（未被拒绝）的成员可以请假", 409);
  if (getLeaveRow(db, activityId, account.id)) throw Errors.conflict("LEAVE_EXISTS", "你已经提交过请假");
  const text = String(reason ?? "").trim();
  if (!text) throw Errors.validation("请填写请假事由");
  if (text.length > 500) throw Errors.validation("请假事由不能超过 500 个字符");
  const result = db.prepare("INSERT INTO registrations (activity_id, account_id, type, reason, status, submit_time) VALUES (?, ?, 'leave', ?, 'pending', ?)").run(
    activityId,
    account.id,
    text,
    now
  );
  return { registrationId: Number(result.lastInsertRowid), status: "pending" };
}

function applyReview(db, actor, reg, decision, now) {
  const activity = db.prepare("SELECT * FROM activities WHERE id = ?").get(reg.activity_id);
  if (!activity) throw Errors.notFound("活动不存在");

  if (reg.type === "signup") {
    if (reg.status === "pending" && decision === "approve") {
      const leave = getLeaveRow(db, reg.activity_id, reg.account_id);
      if (leave && leave.status === "approved") {
        db.prepare("UPDATE registrations SET status = 'rejected', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, reg.id);
        return { status: "rejected", note: "该成员请假已通过，报名不再通过" };
      }
      if (activity.approved_signup_count < activity.max_participants) {
        db.prepare("UPDATE registrations SET status = 'approved', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, reg.id);
        db.prepare("UPDATE activities SET approved_signup_count = approved_signup_count + 1, updated_at = ? WHERE id = ?").run(now, activity.id);
        return { status: "approved" };
      }
      db.prepare("UPDATE registrations SET status = 'waitlisted', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, reg.id);
      return { status: "waitlisted" };
    }
    if (decision === "reject" && ["pending", "approved", "waitlisted"].includes(reg.status)) {
      const released = reg.status === "approved";
      db.prepare("UPDATE registrations SET status = 'rejected', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, reg.id);
      if (released) {
        db.prepare("UPDATE activities SET approved_signup_count = approved_signup_count - 1, updated_at = ? WHERE id = ?").run(now, activity.id);
        promoteWaitlist(db, activity.id, now);
      }
      return { status: "rejected" };
    }
    throw new ApiError("INVALID_TRANSITION", "当前报名状态不允许这个审核操作", 409);
  }

  if (reg.type === "leave") {
    if (reg.status !== "pending") throw new ApiError("ALREADY_REVIEWED", "该请假已处理过", 409);
    if (decision === "approve") {
      db.prepare("UPDATE registrations SET status = 'approved', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, reg.id);
      const signup = getSignupRow(db, reg.activity_id, reg.account_id);
      if (signup && ["pending", "waitlisted"].includes(signup.status)) {
        db.prepare("UPDATE registrations SET status = 'rejected', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, signup.id);
        if (signup.status === "waitlisted") promoteWaitlist(db, reg.activity_id, now);
      }
      return { status: "approved" };
    }
    if (decision === "reject") {
      db.prepare("UPDATE registrations SET status = 'rejected', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, reg.id);
      return { status: "rejected" };
    }
    throw Errors.validation("审核结果不合法");
  }

  throw Errors.validation("报名类型不合法");
}

export function reviewRegistration(db, actor, registrationId, decision, now = Date.now()) {
  if (!["approve", "reject"].includes(decision)) throw Errors.validation("审核结果不合法");
  const reg = db.prepare("SELECT * FROM registrations WHERE id = ?").get(registrationId);
  if (!reg) throw Errors.notFound("报名记录不存在");
  const activity = getActivityRow(db, reg.activity_id);
  if (!activity) throw Errors.notFound("活动不存在");
  assertCanManageActivity(db, actor, activity);
  const result = withTransaction(db, () => applyReview(db, actor, reg, decision, now));
  writeAudit(db, { actorType: "account", actorId: actor.id, action: "review_registration", target: `registration:${registrationId}`, detail: { decision, result: result.status } });
  return result;
}

export function reviewRegistrationBatch(db, actor, activityId, registrationIds, decision, now = Date.now()) {
  if (!["approve", "reject"].includes(decision)) throw Errors.validation("审核结果不合法");
  if (!Array.isArray(registrationIds) || registrationIds.length === 0) throw Errors.validation("请选择要审核的记录");
  const activity = getActivityRow(db, activityId);
  if (!activity) throw Errors.notFound("活动不存在");
  assertCanManageActivity(db, actor, activity);
  const ids = registrationIds.map(Number).filter((id) => Number.isInteger(id));
  if (!ids.length) throw Errors.validation("记录编号不合法");

  return withTransaction(db, () => {
    const results = [];
    const ordered = ids
      .map((id) => db.prepare("SELECT * FROM registrations WHERE id = ? AND activity_id = ?").get(id, activityId))
      .filter(Boolean)
      .sort((a, b) => a.submit_time - b.submit_time || a.id - b.id);
    for (const reg of ordered) {
      try {
        results.push({ id: reg.id, ...applyReview(db, actor, reg, decision, now) });
      } catch (error) {
        if (error instanceof ApiError) {
          results.push({ id: reg.id, status: "skipped", note: error.message });
        } else {
          throw error;
        }
      }
    }
    return results;
  });
}

export function promoteWaitlist(db, activityId, now = Date.now()) {
  const promoted = [];
  while (true) {
    const current = getActivityRow(db, activityId);
    if (!current || current.approved_signup_count >= current.max_participants) break;
    const next = db.prepare(
      `SELECT r.* FROM registrations r
       WHERE r.activity_id = ? AND r.type = 'signup' AND r.status = 'waitlisted'
         AND NOT EXISTS (
           SELECT 1 FROM registrations l
           WHERE l.activity_id = r.activity_id AND l.account_id = r.account_id AND l.type = 'leave' AND l.status = 'approved'
         )
       ORDER BY r.submit_time ASC, r.id ASC LIMIT 1`
    ).get(activityId);
    if (!next) break;
    db.prepare("UPDATE registrations SET status = 'approved', promoted_at = ?, review_time = ? WHERE id = ?").run(now, now, next.id);
    db.prepare("UPDATE activities SET approved_signup_count = approved_signup_count + 1, updated_at = ? WHERE id = ?").run(now, activityId);
    promoted.push(next.id);
  }
  return promoted;
}

const SIGNUP_LABELS = { approved: "报名成功", pending: "待审核", waitlisted: "排队中", rejected: "未通过" };
const LEAVE_LABELS = { approved: "已同意", pending: "待审核", rejected: "未同意" };

export function listRegistrations(db, actor, activityId, { type = null, status = null } = {}) {
  const activity = getActivityRow(db, activityId);
  if (!activity) throw Errors.notFound("活动不存在");
  assertCanManageActivity(db, actor, activity);
  const clauses = ["r.activity_id = ?"];
  const params = [activityId];
  if (type) {
    clauses.push("r.type = ?");
    params.push(type);
  }
  if (status) {
    clauses.push("r.status = ?");
    params.push(status);
  }
  const rows = db.prepare(
    `SELECT r.*, a.name, a.student_id, a.class_name, att.sign_time
     FROM registrations r
     JOIN accounts a ON a.id = r.account_id
     LEFT JOIN attendance att ON att.activity_id = r.activity_id AND att.account_id = r.account_id
     WHERE ${clauses.join(" AND ")}
     ORDER BY r.submit_time`
  ).all(...params);
  return rows.map((row) => ({
    id: row.id,
    accountId: row.account_id,
    type: row.type,
    status: row.status,
    reason: row.reason,
    submitTime: row.submit_time,
    reviewTime: row.review_time,
    name: row.name,
    studentId: row.student_id,
    className: row.class_name,
    signTime: row.sign_time ?? null
  }));
}

export function listMyRegistrations(db, accountId) {
  const rows = db.prepare(
    `SELECT r.*, act.title, act.start_time, act.end_time, act.location, act.status AS activity_status
     FROM registrations r JOIN activities act ON act.id = r.activity_id
     WHERE r.account_id = ?
     ORDER BY r.submit_time DESC`
  ).all(accountId);
  return rows.map((row) => ({
    id: row.id,
    activityId: row.activity_id,
    type: row.type,
    status: row.status,
    reason: row.reason,
    submitTime: row.submit_time,
    activity: {
      title: row.title,
      startTime: row.start_time,
      endTime: row.end_time,
      location: row.location,
      status: row.activity_status
    }
  }));
}

export async function exportAttendanceList(db, config, actor, activityId) {
  const activity = getActivityRow(db, activityId);
  if (!activity) throw Errors.notFound("活动不存在");
  assertCanManageActivity(db, actor, activity);

  const rows = db.prepare(
    `SELECT r.account_id, r.submit_time, r.status AS signup_status, a.name, a.student_id, a.class_name,
            l.status AS leave_status, att.sign_time
     FROM registrations r
     JOIN accounts a ON a.id = r.account_id
     LEFT JOIN registrations l ON l.activity_id = r.activity_id AND l.account_id = r.account_id AND l.type = 'leave'
     LEFT JOIN attendance att ON att.activity_id = r.activity_id AND att.account_id = r.account_id
     WHERE r.activity_id = ? AND r.type = 'signup'
     ORDER BY r.submit_time`
  ).all(activityId);

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("报名签到名单");
  sheet.columns = [
    { header: "序号", key: "index", width: 8 },
    { header: "姓名", key: "name", width: 14 },
    { header: "学号", key: "studentId", width: 18 },
    { header: "班级", key: "className", width: 20 },
    { header: "报名结果", key: "signup", width: 12 },
    { header: "请假结果", key: "leave", width: 12 },
    { header: "签到结果", key: "checkin", width: 12 },
    { header: "签到时间", key: "signTime", width: 22 }
  ];
  rows.forEach((row, index) => {
    const signTime = row.sign_time ? new Date(row.sign_time) : null;
    sheet.addRow({
      index: index + 1,
      name: row.name,
      studentId: row.student_id,
      className: row.class_name,
      signup: SIGNUP_LABELS[row.signup_status] ?? row.signup_status,
      leave: row.leave_status ? LEAVE_LABELS[row.leave_status] ?? row.leave_status : "",
      checkin: row.sign_time ? "已签到" : "未签到",
      signTime: signTime ? `${signTime.getFullYear()}-${String(signTime.getMonth() + 1).padStart(2, "0")}-${String(signTime.getDate()).padStart(2, "0")} ${String(signTime.getHours()).padStart(2, "0")}:${String(signTime.getMinutes()).padStart(2, "0")}` : ""
    });
  });

  const exportsDir = path.join(config.uploadsDir, "exports");
  fs.mkdirSync(exportsDir, { recursive: true });
  const fileName = `activity-${activityId}-${Date.now()}.xlsx`;
  const relPath = path.join("exports", fileName);
  await workbook.xlsx.writeFile(path.join(config.uploadsDir, relPath));
  const size = fs.statSync(path.join(config.uploadsDir, relPath)).size;
  const result = db.prepare(
    "INSERT INTO files (rel_path, original_name, mime, size, purpose, activity_id, uploader_id, created_at) VALUES (?, ?, ?, ?, 'export', ?, ?, ?)"
  ).run(relPath, `活动${activityId}名单.xlsx`, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", size, activityId, actor.id, Date.now());
  writeAudit(db, { actorType: "account", actorId: actor.id, action: "export_activity", target: `activity:${activityId}` });
  return { fileId: Number(result.lastInsertRowid), fileName: `活动${activityId}名单.xlsx` };
}
