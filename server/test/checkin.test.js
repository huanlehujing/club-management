import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestServer, loginAs } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";
import { signupActivity, submitLeave, reviewRegistration } from "../src/services/registrations.js";
import { refreshCheckinTokens } from "../src/services/checkin.js";
import { hmacSign } from "../src/security.js";

let ctx;
let adminClient;
let staffClient;
let leaveUserClient;
let staffId;
let leaveUserId;
let activityId;
let otherActivityId;

const HOUR = 60 * 60 * 1000;

async function createActiveActivity(payloadOverrides = {}) {
  const now = Date.now();
  const created = await adminClient.post("/api/activities", {
    title: "湖边晨跑",
    content: "集合后出发",
    location: "东门",
    startTime: now - 1 * HOUR,
    endTime: now + 2 * HOUR,
    registrationDeadline: now - 2 * HOUR,
    maxParticipants: 20,
    needApproval: false,
    needReminder: false,
    hostClubIds: [1],
    ...payloadOverrides
  });
  return created.data.id;
}

before(async () => {
  ctx = await startTestServer();
  const adminId = createAccount(ctx.db, { studentId: "20261201", name: "跑团团长", className: "一班", password: "club-pass-123", mustChangePassword: false });
  staffId = createAccount(ctx.db, { studentId: "20261202", name: "签到员", className: "二班", password: "user-pass-123", mustChangePassword: false });
  leaveUserId = createAccount(ctx.db, { studentId: "20261203", name: "请假者", className: "三班", password: "user-pass-123", mustChangePassword: false });
  createAccount(ctx.db, { studentId: "20261204", name: "路人", className: "四班", password: "user-pass-123", mustChangePassword: false });
  const superClient = null; // 不用超级管理员，直接建库数据

  const clubResult = ctx.db.prepare("INSERT INTO clubs (name, description, status, created_at, updated_at) VALUES ('跑团', '', 'active', ?, ?)").run(Date.now(), Date.now());
  const clubId = Number(clubResult.lastInsertRowid);
  ctx.db.prepare("INSERT INTO memberships (club_id, account_id, role, created_at, updated_at) VALUES (?, ?, 'admin', ?, ?)").run(clubId, adminId, Date.now(), Date.now());

  adminClient = await loginAs(ctx.base, "20261201", "club-pass-123");
  staffClient = await loginAs(ctx.base, "20261202", "user-pass-123");
  leaveUserClient = await loginAs(ctx.base, "20261203", "user-pass-123");

  activityId = await createActiveActivity({ hostClubIds: [clubId] });
  otherActivityId = await createActiveActivity({ title: "另一场", hostClubIds: [clubId] });

  const signupTime = Date.now() - 3 * HOUR;
  signupActivity(ctx.db, { id: staffId }, activityId, signupTime);
  signupActivity(ctx.db, { id: leaveUserId }, activityId, signupTime);
  signupActivity(ctx.db, { id: staffId }, otherActivityId, signupTime);

  const leave = submitLeave(ctx.db, { id: leaveUserId }, activityId, "家里有事", signupTime + 1000);
  reviewRegistration(ctx.db, { id: adminId, role: "member" }, leave.registrationId, "approve", signupTime + 2000);

  await adminClient.patch(`/api/activities/${activityId}`, { checkinStaffIds: [staffId] });
  await adminClient.patch(`/api/activities/${otherActivityId}`, { checkinStaffIds: [staffId] });
});

after(async () => {
  await ctx.stop();
});

test("请假通过的成员不能取签到码", async () => {
  const result = await leaveUserClient.get(`/api/activities/${activityId}/checkin-code`);
  assert.equal(result.status, 409);
  assert.equal(result.code, "CHECKIN_NOT_ELIGIBLE");
});

test("签到全流程：取码、非签到员拒绝、签到成功、重复签到拦截", async () => {
  const codeResult = await staffClient.get(`/api/activities/${activityId}/checkin-code`);
  assert.equal(codeResult.ok, true);
  assert.ok(codeResult.data.qrDataUrl.startsWith("data:image/png;base64,"));
  assert.ok(codeResult.data.expiresAt > Date.now());

  const notStaff = await leaveUserClient.post(`/api/activities/${activityId}/checkin/verify`, { code: codeResult.data.code });
  assert.equal(notStaff.status, 403);

  const verify = await staffClient.post(`/api/activities/${activityId}/checkin/verify`, { code: codeResult.data.code });
  assert.equal(verify.ok, true);
  assert.equal(verify.data.target.name, "签到员");

  const status = await staffClient.get(`/api/activities/${activityId}/checkin/status`);
  assert.equal(status.data.checkedIn, true);

  const repeat = await staffClient.post(`/api/activities/${activityId}/checkin/verify`, { code: codeResult.data.code });
  assert.equal(repeat.status, 409);
  assert.equal(repeat.code, "ALREADY_CHECKED");
});

test("签到码：篡改签名与过期都被拒绝", async () => {
  // 换一个还没签到的人取码
  const uid = createAccount(ctx.db, { studentId: "20261205", name: "待签", className: "五班", password: "user-pass-123", mustChangePassword: false });
  signupActivity(ctx.db, { id: uid }, activityId, Date.now() - 3 * HOUR);
  const client = await loginAs(ctx.base, "20261205", "user-pass-123");
  const codeResult = await client.get(`/api/activities/${activityId}/checkin-code`);
  assert.equal(codeResult.ok, true);
  const code = codeResult.data.code;

  const tampered = code.slice(0, -2) + (code.endsWith("AA") ? "BB" : "AA");
  const bad = await staffClient.post(`/api/activities/${activityId}/checkin/verify`, { code: tampered });
  assert.equal(bad.status, 400);
  assert.equal(bad.code, "INVALID_CODE");

  const payload = Buffer.from(JSON.stringify({ a: activityId, u: uid, t: "token-x", e: Date.now() - 1000, n: "n" })).toString("base64url");
  const expired = `club1.${payload}.${hmacSign(ctx.config.checkinKey, payload)}`;
  const expiredResult = await staffClient.post(`/api/activities/${activityId}/checkin/verify`, { code: expired });
  assert.equal(expiredResult.status, 409);
  assert.equal(expiredResult.code, "CODE_EXPIRED");
});

test("活动动态令牌轮换后旧码失效", async () => {
  const uid = createAccount(ctx.db, { studentId: "20261206", name: "待签二", className: "六班", password: "user-pass-123", mustChangePassword: false });
  signupActivity(ctx.db, { id: uid }, activityId, Date.now() - 3 * HOUR);
  const client = await loginAs(ctx.base, "20261206", "user-pass-123");
  const codeResult = await client.get(`/api/activities/${activityId}/checkin-code`);
  assert.equal(codeResult.ok, true);

  ctx.db.prepare("UPDATE activities SET current_token = 'rotated-token' WHERE id = ?").run(activityId);
  const result = await staffClient.post(`/api/activities/${activityId}/checkin/verify`, { code: codeResult.data.code });
  assert.equal(result.status, 409);
  assert.equal(result.code, "TOKEN_EXPIRED");
});

test("定时轮换会更新活动令牌", async () => {
  const before = ctx.db.prepare("SELECT current_token FROM activities WHERE id = ?").get(activityId).current_token;
  refreshCheckinTokens(ctx.db, ctx.config, Date.now() + 61_000);
  const after = ctx.db.prepare("SELECT current_token FROM activities WHERE id = ?").get(activityId).current_token;
  assert.notEqual(before, after);
});

test("跨活动扫码被拒绝", async () => {
  const uid = createAccount(ctx.db, { studentId: "20261207", name: "跨场", className: "七班", password: "user-pass-123", mustChangePassword: false });
  signupActivity(ctx.db, { id: uid }, otherActivityId, Date.now() - 3 * HOUR);
  const client = await loginAs(ctx.base, "20261207", "user-pass-123");
  const codeResult = await client.get(`/api/activities/${otherActivityId}/checkin-code`);
  assert.equal(codeResult.ok, true);

  const result = await staffClient.post(`/api/activities/${activityId}/checkin/verify`, { code: codeResult.data.code });
  assert.equal(result.status, 400);
  assert.equal(result.code, "WRONG_ACTIVITY");
});

test("未开始的活动不能取签到码", async () => {
  const now = Date.now();
  const created = await adminClient.post("/api/activities", {
    title: "明天再说",
    content: "x",
    location: "x",
    startTime: now + 24 * HOUR,
    endTime: now + 26 * HOUR,
    registrationDeadline: now + 12 * HOUR,
    maxParticipants: 10,
    needApproval: false,
    needReminder: false,
    hostClubIds: [1]
  });
  assert.equal(created.ok, true);
  const result = await staffClient.get(`/api/activities/${created.data.id}/checkin-code`);
  assert.equal(result.status, 409);
  assert.equal(result.code, "CHECKIN_NOT_OPEN");
});
