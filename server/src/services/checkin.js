import QRCode from "qrcode";
import { ApiError, Errors } from "../errors.js";
import { hmacSign, randomToken } from "../security.js";
import { getActivityRow, isInActiveWindow } from "./activities.js";
import { getLeaveRow, getSignupRow } from "./registrations.js";
import { maskStudentId } from "./accounts.js";
import { parseJsonArray } from "./permissions.js";

export function refreshCheckinTokens(db, config, now = Date.now()) {
  const rows = db.prepare("SELECT id, start_time, end_time, status, current_token, token_updated_at FROM activities").all();
  let refreshed = 0;
  for (const row of rows) {
    if (!isInActiveWindow(row, now)) continue;
    if (!row.current_token || row.token_updated_at === null || now - row.token_updated_at >= config.checkinTokenIntervalMs) {
      db.prepare("UPDATE activities SET current_token = ?, token_updated_at = ? WHERE id = ?").run(randomToken(18), now, row.id);
      refreshed += 1;
    }
  }
  return refreshed;
}

function ensureFreshToken(db, config, row, now) {
  if (!row.current_token || row.token_updated_at === null || now - row.token_updated_at > config.checkinCodeTtlMs) {
    const token = randomToken(18);
    db.prepare("UPDATE activities SET current_token = ?, token_updated_at = ? WHERE id = ?").run(token, now, row.id);
    return token;
  }
  return row.current_token;
}

export function assertCheckinEligible(db, activityId, accountId, now = Date.now()) {
  const signup = getSignupRow(db, activityId, accountId);
  if (!signup || signup.status !== "approved") {
    throw new ApiError("CHECKIN_NOT_ELIGIBLE", "报名未通过，不能签到", 409);
  }
  const leave = getLeaveRow(db, activityId, accountId);
  if (leave && leave.status === "approved") {
    throw new ApiError("CHECKIN_NOT_ELIGIBLE", "请假已通过，本次不能签到", 409);
  }
  const attendance = db.prepare("SELECT id FROM attendance WHERE activity_id = ? AND account_id = ?").get(activityId, accountId);
  if (attendance) throw new ApiError("ALREADY_CHECKED", "你已经签过到了", 409);
}

export async function issueCheckinCode(db, config, account, activityId, now = Date.now()) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  if (!isInActiveWindow(row, now)) throw new ApiError("CHECKIN_NOT_OPEN", "活动不在签到时间内", 409);
  assertCheckinEligible(db, activityId, account.id, now);
  const token = ensureFreshToken(db, config, row, now);
  const expiresAt = now + config.checkinCodeTtlMs;
  const payload = Buffer.from(
    JSON.stringify({ a: row.id, u: account.id, t: token, e: expiresAt, n: randomToken(8) })
  ).toString("base64url");
  const signature = hmacSign(config.checkinKey, payload);
  const code = `club1.${payload}.${signature}`;
  const qrDataUrl = await QRCode.toDataURL(code, { width: 480, margin: 1 });
  return { code, qrDataUrl, expiresAt, activityTitle: row.title };
}

export function getCheckinStatus(db, account, activityId, now = Date.now()) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  const attendance = db.prepare("SELECT sign_time FROM attendance WHERE activity_id = ? AND account_id = ?").get(activityId, account.id);
  const inWindow = isInActiveWindow(row, now);
  if (attendance) {
    return { checkedIn: true, signTime: attendance.sign_time, inWindow, eligible: true };
  }
  const signup = getSignupRow(db, activityId, account.id);
  const leave = getLeaveRow(db, activityId, account.id);
  const eligible = Boolean(signup && signup.status === "approved" && !(leave && leave.status === "approved"));
  return { checkedIn: false, signTime: null, inWindow, eligible };
}

export function verifyCheckin(db, config, staff, codeString, expectedActivityId = null, now = Date.now()) {
  if (typeof codeString !== "string" || !codeString.startsWith("club1.")) {
    throw new ApiError("INVALID_CODE", "签到码格式不正确", 400);
  }
  const parts = codeString.split(".");
  if (parts.length !== 3) throw new ApiError("INVALID_CODE", "签到码格式不正确", 400);
  const [, payload, signature] = parts;
  if (hmacSign(config.checkinKey, payload) !== signature) {
    throw new ApiError("INVALID_CODE", "签到码无效", 400);
  }
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new ApiError("INVALID_CODE", "签到码内容损坏", 400);
  }
  if (expectedActivityId !== null && Number(data.a) !== Number(expectedActivityId)) {
    throw new ApiError("WRONG_ACTIVITY", "这个签到码不属于当前活动", 400);
  }
  if (!Number.isFinite(data.e) || data.e < now) {
    throw new ApiError("CODE_EXPIRED", "签到码已过期，请让对方刷新签到页面", 409);
  }
  const row = getActivityRow(db, data.a);
  if (!row) throw Errors.notFound("活动不存在");
  if (!isInActiveWindow(row, now)) throw new ApiError("CHECKIN_NOT_OPEN", "活动不在签到时间内", 409);
  const staffIds = parseJsonArray(row.checkin_staff_ids);
  if (!staffIds.includes(staff.id)) throw Errors.forbidden("你不是本活动的签到员");
  if (data.t !== row.current_token || row.token_updated_at === null || now - row.token_updated_at > config.checkinCodeTtlMs) {
    throw new ApiError("TOKEN_EXPIRED", "签到码已过期（活动动态码已更新），请让对方刷新", 409);
  }
  assertCheckinEligible(db, row.id, data.u, now);
  const target = db.prepare("SELECT id, name, student_id, class_name FROM accounts WHERE id = ?").get(data.u);
  if (!target) throw Errors.notFound("签到对象不存在");
  const result = db.prepare("INSERT INTO attendance (activity_id, account_id, sign_time, method, staff_id) VALUES (?, ?, ?, 'qrcode', ?)").run(
    row.id,
    target.id,
    now,
    staff.id
  );
  return {
    attendanceId: Number(result.lastInsertRowid),
    signTime: now,
    activityTitle: row.title,
    target: { id: target.id, name: target.name, studentId: maskStudentId(target.student_id), className: target.class_name }
  };
}
