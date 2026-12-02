import { ApiError, Errors } from "../errors.js";
import { withTransaction } from "../db.js";
import { writeAudit } from "../audit.js";
import { isClubAdmin, isSuperAdmin, parseJsonArray } from "./permissions.js";
import { isWechatConfigured, sendSubscribeMessage } from "./wechat.js";
import { describeWechatFailure } from "./plainErrors.js";

const HOST_LIMIT = 10;

export function toMillis(value, label) {
  if (value === undefined || value === null || value === "") throw Errors.validation(`${label}不能为空`);
  const ms = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(ms)) throw Errors.validation(`${label}格式不正确`);
  return Math.floor(ms);
}

export function getActivityRow(db, id) {
  return db.prepare("SELECT * FROM activities WHERE id = ?").get(Number(id)) || null;
}

export function canManageActivity(db, account, row) {
  if (isSuperAdmin(account)) return true;
  const hostIds = parseJsonArray(row.host_club_ids);
  return isClubAdmin(db, hostIds[0], account.id);
}

export function assertCanManageActivity(db, account, row) {
  if (!canManageActivity(db, account, row)) {
    throw Errors.forbidden("仅第一主办社团管理员或超级管理员可以操作");
  }
}

export function phaseOf(row, now = Date.now()) {
  if (row.status === "archived") return "archived";
  if (row.status === "finished") return "finished";
  if (now >= row.end_time) return "ended";
  if (now >= row.start_time) return "ongoing";
  return "published";
}

export function isInActiveWindow(row, now = Date.now()) {
  return ["published", "ongoing"].includes(row.status) && now >= row.start_time && now <= row.end_time;
}

export function hydrateActivity(db, row, now = Date.now()) {
  const ids = parseJsonArray(row.host_club_ids);
  const clubs = ids.length
    ? db.prepare(`SELECT id, name, status FROM clubs WHERE id IN (${ids.map(() => "?").join(",")})`).all(...ids)
    : [];
  const clubMap = new Map(clubs.map((club) => [club.id, club]));
  const phase = phaseOf(row, now);
  const remaining = Math.max(row.max_participants - row.approved_signup_count, 0);
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    hostClubIds: ids,
    hostClubs: ids.map((id) => clubMap.get(id) || { id, name: "已删除社团", status: "inactive" }),
    startTime: row.start_time,
    endTime: row.end_time,
    location: row.location,
    registrationDeadline: row.registration_deadline,
    maxParticipants: row.max_participants,
    approvedSignupCount: row.approved_signup_count,
    remaining,
    needApproval: Boolean(row.need_approval),
    needReminder: Boolean(row.need_reminder),
    status: row.status,
    phase,
    openForSignup: row.status === "published" && now <= row.registration_deadline && row.approved_signup_count < row.max_participants,
    checkinStaffIds: parseJsonArray(row.checkin_staff_ids),
    archiveManagerIds: parseJsonArray(row.archive_manager_ids),
    creatorId: row.creator_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function normalizeHostClubIds(db, account, rawIds) {
  if (!Array.isArray(rawIds) || rawIds.length === 0) throw Errors.validation("至少选择一个主办社团");
  if (rawIds.length > HOST_LIMIT) throw Errors.validation(`主办社团最多 ${HOST_LIMIT} 个`);
  const ids = rawIds.map((value) => Number(value));
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) throw Errors.validation("主办社团编号不合法");
  if (new Set(ids).size !== ids.length) throw Errors.validation("主办社团不能重复");
  for (const clubId of ids) {
    const club = db.prepare("SELECT id, status FROM clubs WHERE id = ?").get(clubId);
    if (!club) throw Errors.validation(`社团 ${clubId} 不存在`);
    if (!isSuperAdmin(account) && !isClubAdmin(db, clubId, account.id)) {
      throw Errors.forbidden("只能选择自己管理的社团作为主办社团");
    }
  }
  return ids;
}

function validateBoolean(value, label) {
  if (typeof value !== "boolean") throw Errors.validation(`${label}必须是布尔值`);
  return value ? 1 : 0;
}

export function createActivity(db, actor, input) {
  const title = String(input.title ?? "").trim();
  const content = String(input.content ?? "").trim();
  const location = String(input.location ?? "").trim();
  if (!title || title.length > 60) throw Errors.validation("标题长度应为 1 至 60 个字符");
  if (!content) throw Errors.validation("活动内容不能为空");
  if (content.length > 20000) throw Errors.validation("活动内容不能超过 20000 个字符");
  if (!location || location.length > 100) throw Errors.validation("地点长度应为 1 至 100 个字符");
  const startTime = toMillis(input.startTime, "开始时间");
  const endTime = toMillis(input.endTime, "结束时间");
  const registrationDeadline = toMillis(input.registrationDeadline, "报名截止时间");
  if (startTime >= endTime) throw Errors.validation("开始时间必须早于结束时间");
  if (registrationDeadline > startTime) throw Errors.validation("报名截止时间不能晚于开始时间");
  const maxParticipants = Number(input.maxParticipants);
  if (!Number.isInteger(maxParticipants) || maxParticipants < 1 || maxParticipants > 10000) {
    throw Errors.validation("人数上限应为 1 至 10000 的整数");
  }
  const needApproval = validateBoolean(input.needApproval, "报名是否需要审核");
  const needReminder = validateBoolean(input.needReminder, "是否开启活动提醒");
  const hostClubIds = normalizeHostClubIds(db, actor, input.hostClubIds);
  const now = Date.now();
  const result = db.prepare(
    `INSERT INTO activities (title, content, host_club_ids, start_time, end_time, location, registration_deadline,
      max_participants, approved_signup_count, need_approval, need_reminder, status, creator_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'published', ?, ?, ?)`
  ).run(title, content, JSON.stringify(hostClubIds), startTime, endTime, location, registrationDeadline, maxParticipants, needApproval, needReminder, actor.id, now, now);
  const activityId = Number(result.lastInsertRowid);
  writeAudit(db, { actorType: "account", actorId: actor.id, action: "create_activity", target: `activity:${activityId}` });
  return activityId;
}

export function updateActivity(db, actor, activityId, patch) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  assertCanManageActivity(db, actor, row);
  const now = Date.now();
  const contentEditable = now <= row.registration_deadline;
  const updates = [];
  const params = [];

  const contentFields = ["title", "content", "location", "startTime", "endTime", "registrationDeadline", "needReminder", "hostClubIds"];
  for (const field of contentFields) {
    if (patch[field] === undefined) continue;
    if (!contentEditable) throw Errors.conflict("EDIT_LOCKED", "报名截止后不能编辑活动内容");
  }

  if (patch.title !== undefined) {
    const title = String(patch.title).trim();
    if (!title || title.length > 60) throw Errors.validation("标题长度应为 1 至 60 个字符");
    updates.push("title = ?");
    params.push(title);
  }
  if (patch.content !== undefined) {
    const content = String(patch.content).trim();
    if (!content || content.length > 20000) throw Errors.validation("活动内容长度应为 1 至 20000 个字符");
    updates.push("content = ?");
    params.push(content);
  }
  if (patch.location !== undefined) {
    const location = String(patch.location).trim();
    if (!location || location.length > 100) throw Errors.validation("地点长度应为 1 至 100 个字符");
    updates.push("location = ?");
    params.push(location);
  }
  const startTime = patch.startTime !== undefined ? toMillis(patch.startTime, "开始时间") : row.start_time;
  const endTime = patch.endTime !== undefined ? toMillis(patch.endTime, "结束时间") : row.end_time;
  const registrationDeadline = patch.registrationDeadline !== undefined ? toMillis(patch.registrationDeadline, "报名截止时间") : row.registration_deadline;
  if (startTime >= endTime) throw Errors.validation("开始时间必须早于结束时间");
  if (registrationDeadline > startTime) throw Errors.validation("报名截止时间不能晚于开始时间");
  if (patch.startTime !== undefined) {
    updates.push("start_time = ?");
    params.push(startTime);
  }
  if (patch.endTime !== undefined) {
    updates.push("end_time = ?");
    params.push(endTime);
  }
  if (patch.registrationDeadline !== undefined) {
    updates.push("registration_deadline = ?");
    params.push(registrationDeadline);
  }
  if (patch.needReminder !== undefined) {
    updates.push("need_reminder = ?");
    params.push(validateBoolean(patch.needReminder, "是否开启活动提醒"));
  }
  if (patch.hostClubIds !== undefined) {
    const hostClubIds = normalizeHostClubIds(db, actor, patch.hostClubIds);
    updates.push("host_club_ids = ?");
    params.push(JSON.stringify(hostClubIds));
  }

  if (patch.checkinStaffIds !== undefined) {
    if (now > row.end_time) throw Errors.conflict("EDIT_LOCKED", "活动结束后不能调整签到员");
    if (!Array.isArray(patch.checkinStaffIds)) throw Errors.validation("签到员列表格式不正确");
    const staffIds = patch.checkinStaffIds.map(Number);
    for (const staffId of staffIds) {
      const signup = db.prepare("SELECT status FROM registrations WHERE activity_id = ? AND account_id = ? AND type = 'signup'").get(activityId, staffId);
      if (!signup || signup.status !== "approved") throw Errors.validation(`账号 ${staffId} 不是报名成功的参与者，不能设为签到员`);
    }
    updates.push("checkin_staff_ids = ?");
    params.push(JSON.stringify(staffIds));
  }

  if (patch.archiveManagerIds !== undefined) {
    if (!Array.isArray(patch.archiveManagerIds)) throw Errors.validation("回顾负责人列表格式不正确");
    const managerIds = patch.archiveManagerIds.map(Number);
    const hostIds = patch.hostClubIds !== undefined ? parseJsonArray(JSON.stringify(patch.hostClubIds.map(Number))) : parseJsonArray(row.host_club_ids);
    for (const managerId of managerIds) {
      const member = db.prepare(
        `SELECT id FROM memberships WHERE account_id = ? AND club_id IN (${hostIds.map(() => "?").join(",")}) LIMIT 1`
      ).get(managerId, ...hostIds);
      if (!member) throw Errors.validation(`账号 ${managerId} 不是主办社团成员，不能设为回顾负责人`);
    }
    updates.push("archive_manager_ids = ?");
    params.push(JSON.stringify(managerIds));
  }

  if (patch.status !== undefined) {
    if (!["finished", "archived"].includes(patch.status)) throw Errors.validation("只允许把活动标记为已结束或回顾已整理");
    if (patch.status === "finished" && now < row.end_time) throw Errors.validation("活动结束时间未到，不能标记为已结束");
    if (patch.status === "archived" && row.status !== "finished") throw Errors.validation("只有已结束的活动才能标记为回顾已整理");
    updates.push("status = ?");
    params.push(patch.status);
  }

  if (patch.maxParticipants !== undefined) {
    throw Errors.conflict("FIELD_LOCKED", "人数上限发布后不能修改");
  }
  if (patch.needApproval !== undefined) {
    throw Errors.conflict("FIELD_LOCKED", "报名审核设置在发布后不能修改");
  }

  if (!updates.length) throw Errors.validation("没有需要修改的内容");
  updates.push("updated_at = ?");
  params.push(now);
  params.push(activityId);
  db.prepare(`UPDATE activities SET ${updates.join(", ")} WHERE id = ?`).run(...params);
  writeAudit(db, { actorType: "account", actorId: actor.id, action: "update_activity", target: `activity:${activityId}`, detail: Object.keys(patch) });
}

function formatReminderTime(ms) {
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function deleteActivity(db, config, actor, activityId) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  assertCanManageActivity(db, actor, row);
  const now = Date.now();
  if (now >= row.start_time) throw Errors.conflict("ACTIVITY_STARTED", "活动开始后不允许删除");

  const subscribers = db.prepare(
    `SELECT s.account_id, a.openid FROM subscriptions s LEFT JOIN accounts a ON a.id = s.account_id
     WHERE s.activity_id = ? AND s.subscribed = 1 AND s.consumed = 0`
  ).all(activityId);

  if (subscribers.length > 0) {
    if (!isWechatConfigured(config) || !config.subscribeTemplateId) {
      throw Errors.wechatNotConfigured("有用户订阅了取消通知，但微信接口未配置，无法发送；活动已保留");
    }
    const failures = [];
    for (const sub of subscribers) {
      if (!sub.openid) {
        failures.push(`账号 ${sub.account_id} 没有绑定微信，无法发送`);
        continue;
      }
      try {
        await sendSubscribeMessage(config, {
          openid: sub.openid,
          templateId: config.subscribeTemplateId,
          page: "pages/activities/index",
          data: {
            thing1: { value: row.title.slice(0, 20) },
            time2: { value: formatReminderTime(row.start_time) },
            thing3: { value: "活动已取消，请勿参加" }
          }
        });
        db.prepare("UPDATE subscriptions SET consumed = 1, updated_at = ? WHERE activity_id = ? AND account_id = ?").run(now, activityId, sub.account_id);
      } catch (error) {
        failures.push(`账号 ${sub.account_id}：${error.message}`);
      }
    }
    if (failures.length > 0) {
      throw new ApiError(
        "CANCEL_NOTIFY_FAILED",
        `有 ${failures.length} 条取消通知没有发出去，活动没有删除。\n原因：${describeWechatFailure(failures[0])}。\n可以稍后再试。`,
        502
      );
    }
  }

  withTransaction(db, () => {
    db.prepare("DELETE FROM registrations WHERE activity_id = ?").run(activityId);
    db.prepare("DELETE FROM attendance WHERE activity_id = ?").run(activityId);
    db.prepare("DELETE FROM subscriptions WHERE activity_id = ?").run(activityId);
    db.prepare("DELETE FROM archives WHERE activity_id = ?").run(activityId);
    db.prepare("DELETE FROM activities WHERE id = ?").run(activityId);
  });
  writeAudit(db, { actorType: "account", actorId: actor.id, action: "delete_activity", target: `activity:${activityId}` });
}

export function listActivities(db, { page = 1, pageSize = 20, hostClubId = null, keyword = "" } = {}) {
  const limit = Math.min(Math.max(Number(pageSize) || 20, 1), 100);
  const offset = (Math.max(Number(page) || 1, 1) - 1) * limit;
  const where = ["status != 'archived'"];
  const params = [];
  if (hostClubId) {
    where.push("EXISTS (SELECT 1 FROM json_each(activities.host_club_ids) WHERE value = ?)");
    params.push(Number(hostClubId));
  }
  const search = String(keyword ?? "").trim().slice(0, 100);
  if (search) {
    const pattern = `%${search}%`;
    where.push("(title LIKE ? OR content LIKE ? OR location LIKE ?)");
    params.push(pattern, pattern, pattern);
  }
  const clause = where.join(" AND ");
  const total = db.prepare(`SELECT COUNT(*) AS count FROM activities WHERE ${clause}`).get(...params).count;
  const rows = db.prepare(`SELECT * FROM activities WHERE ${clause} ORDER BY start_time DESC, id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
  const now = Date.now();
  return {
    items: rows.map((row) => hydrateActivity(db, row, now)),
    total,
    page: Math.max(Number(page) || 1, 1),
    pageSize: limit,
    hasMore: offset + rows.length < total
  };
}

export function getActivityDetail(db, account, activityId) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  const hydrated = hydrateActivity(db, row);
  const signup = db.prepare("SELECT * FROM registrations WHERE activity_id = ? AND account_id = ? AND type = 'signup'").get(activityId, account.id);
  const leave = db.prepare("SELECT * FROM registrations WHERE activity_id = ? AND account_id = ? AND type = 'leave'").get(activityId, account.id);
  const attendance = db.prepare("SELECT * FROM attendance WHERE activity_id = ? AND account_id = ?").get(activityId, account.id);
  const subscription = db.prepare("SELECT subscribed FROM subscriptions WHERE activity_id = ? AND account_id = ?").get(activityId, account.id);
  const canManage = canManageActivity(db, account, row);
  const staffIds = parseJsonArray(row.checkin_staff_ids);
  const managerIds = parseJsonArray(row.archive_manager_ids);
  return {
    ...hydrated,
    my: {
      signup: signup ? { id: signup.id, status: signup.status, submitTime: signup.submit_time } : null,
      leave: leave ? { id: leave.id, status: leave.status, reason: leave.reason, submitTime: leave.submit_time } : null,
      checkedIn: Boolean(attendance),
      signTime: attendance ? attendance.sign_time : null,
      subscribed: subscription ? Boolean(subscription.subscribed) : null
    },
    permissions: {
      canManage,
      isCheckinStaff: staffIds.includes(account.id),
      canUploadArchive: canManage || managerIds.includes(account.id)
    }
  };
}
