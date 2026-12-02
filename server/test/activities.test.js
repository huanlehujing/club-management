import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestServer, loginAs } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";

let ctx;
let adminClient;
let st1Client;
let st2Client;
let st3Client;
let superClient;
let clubId;

const DAY = 24 * 60 * 60 * 1000;

function activityPayload(overrides = {}) {
  const now = Date.now();
  return {
    title: "周末外拍",
    content: "带上相机去湖边",
    location: "人工湖",
    startTime: now + 2 * DAY,
    endTime: now + 2 * DAY + 3 * 60 * 60 * 1000,
    registrationDeadline: now + DAY,
    maxParticipants: 30,
    needApproval: false,
    needReminder: false,
    hostClubIds: [clubId],
    ...overrides
  };
}

before(async () => {
  ctx = await startTestServer();
  createAccount(ctx.db, { studentId: "90000001", name: "超管", className: "教师", password: "admin-pass-123", mustChangePassword: false, role: "super_admin" });
  const adminId = createAccount(ctx.db, { studentId: "20261101", name: "社长", className: "一班", password: "club-pass-123", mustChangePassword: false });
  createAccount(ctx.db, { studentId: "20261102", name: "甲", className: "二班", password: "user-pass-123", mustChangePassword: false });
  createAccount(ctx.db, { studentId: "20261103", name: "乙", className: "三班", password: "user-pass-123", mustChangePassword: false });
  createAccount(ctx.db, { studentId: "20261104", name: "丙", className: "四班", password: "user-pass-123", mustChangePassword: false });

  superClient = await loginAs(ctx.base, "90000001", "admin-pass-123");
  adminClient = await loginAs(ctx.base, "20261101", "club-pass-123");
  st1Client = await loginAs(ctx.base, "20261102", "user-pass-123");
  st2Client = await loginAs(ctx.base, "20261103", "user-pass-123");
  st3Client = await loginAs(ctx.base, "20261104", "user-pass-123");

  const club = await superClient.post("/api/admin/clubs", { name: "户外社" });
  clubId = club.data.id;
  await adminClient.post(`/api/clubs/${clubId}/join`);
  const requests = await superClient.get(`/api/clubs/${clubId}/requests`);
  await superClient.post(`/api/clubs/${clubId}/requests/${requests.data.items[0].id}/review`, { decision: "approve" });
  await superClient.post(`/api/admin/clubs/${clubId}/members/${adminId}/role`, { role: "admin" });
});

after(async () => {
  await ctx.stop();
});

test("活动创建：参数校验与权限", async () => {
  const missingTitle = await adminClient.post("/api/activities", activityPayload({ title: "" }));
  assert.equal(missingTitle.status, 400);

  const badCapacity = await adminClient.post("/api/activities", activityPayload({ maxParticipants: 0 }));
  assert.equal(badCapacity.status, 400);

  const badDeadline = await adminClient.post("/api/activities", activityPayload({ registrationDeadline: Date.now() + 3 * DAY }));
  assert.equal(badDeadline.status, 400);

  const nonAdmin = await st1Client.post("/api/activities", activityPayload());
  assert.equal(nonAdmin.status, 403);
});

test("活动创建成功、列表筛选与详情", async () => {
  const created = await adminClient.post("/api/activities", activityPayload());
  assert.equal(created.ok, true);
  const activityId = created.data.id;

  const list = await st1Client.get("/api/activities?page=1&pageSize=20");
  assert.equal(list.ok, true);
  assert.ok(list.data.items.some((item) => item.id === activityId));

  const filtered = await st1Client.get(`/api/activities?hostClubId=${clubId}`);
  assert.ok(filtered.data.items.some((item) => item.id === activityId));

  const other = await st1Client.get("/api/activities?hostClubId=9999");
  assert.equal(other.data.items.length, 0);

  const detail = await st1Client.get(`/api/activities/${activityId}`);
  assert.equal(detail.data.title, "周末外拍");
  assert.equal(detail.data.my.signup, null);
  assert.equal(detail.data.permissions.canManage, false);

  const adminDetail = await adminClient.get(`/api/activities/${activityId}`);
  assert.equal(adminDetail.data.permissions.canManage, true);
});

test("活动编辑：人数上限锁定、截止后内容锁定、状态流转校验", async () => {
  const created = await adminClient.post("/api/activities", activityPayload());
  const activityId = created.data.id;

  const lockCapacity = await adminClient.patch(`/api/activities/${activityId}`, { maxParticipants: 50 });
  assert.equal(lockCapacity.status, 409);
  assert.equal(lockCapacity.code, "FIELD_LOCKED");

  const editTitle = await adminClient.patch(`/api/activities/${activityId}`, { title: "周末外拍（改）" });
  assert.equal(editTitle.ok, true);

  const nonManager = await st2Client.patch(`/api/activities/${activityId}`, { title: "改" });
  assert.equal(nonManager.status, 403);

  const earlyFinish = await adminClient.patch(`/api/activities/${activityId}`, { status: "finished" });
  assert.equal(earlyFinish.status, 400);

  const earlyArchive = await adminClient.patch(`/api/activities/${activityId}`, { status: "archived" });
  assert.equal(earlyArchive.status, 400);

  const now = Date.now();
  const pastDeadline = await adminClient.post(
    "/api/activities",
    activityPayload({ startTime: now + DAY, endTime: now + DAY + 3600000, registrationDeadline: now - 1000 })
  );
  const lockedEdit = await adminClient.patch(`/api/activities/${pastDeadline.data.id}`, { title: "再改" });
  assert.equal(lockedEdit.status, 409);
  assert.equal(lockedEdit.code, "EDIT_LOCKED");
});

test("报名：免审核直通、名额满拒绝新报名", async () => {
  const created = await adminClient.post("/api/activities", activityPayload({ maxParticipants: 2 }));
  const activityId = created.data.id;

  const first = await st1Client.post(`/api/activities/${activityId}/signup`);
  assert.equal(first.ok, true);
  assert.equal(first.data.status, "approved");

  const duplicate = await st1Client.post(`/api/activities/${activityId}/signup`);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.code, "ALREADY_SIGNED_UP");

  const second = await st2Client.post(`/api/activities/${activityId}/signup`);
  assert.equal(second.data.status, "approved");

  const full = await st3Client.post(`/api/activities/${activityId}/signup`);
  assert.equal(full.status, 409);
  assert.equal(full.code, "ACTIVITY_FULL");

  const detail = await st1Client.get(`/api/activities/${activityId}`);
  assert.equal(detail.data.approvedSignupCount, 2);
  assert.equal(detail.data.remaining, 0);
  assert.equal(detail.data.openForSignup, false);
});

test("审核与候补：名额满转排队，释放后自动递补", async () => {
  const created = await adminClient.post("/api/activities", activityPayload({ maxParticipants: 1, needApproval: true }));
  const activityId = created.data.id;

  const s1 = await st1Client.post(`/api/activities/${activityId}/signup`);
  assert.equal(s1.data.status, "pending");
  const s2 = await st2Client.post(`/api/activities/${activityId}/signup`);
  assert.equal(s2.data.status, "pending");

  const approve1 = await adminClient.post(`/api/activities/${activityId}/registrations/${s1.data.registrationId}/review`, { decision: "approve" });
  assert.equal(approve1.data.status, "approved");

  const approve2 = await adminClient.post(`/api/activities/${activityId}/registrations/${s2.data.registrationId}/review`, { decision: "approve" });
  assert.equal(approve2.data.status, "waitlisted");

  const remove1 = await adminClient.post(`/api/activities/${activityId}/registrations/${s1.data.registrationId}/review`, { decision: "reject" });
  assert.equal(remove1.data.status, "rejected");

  const list = await adminClient.get(`/api/activities/${activityId}/registrations?type=signup`);
  const s2row = list.data.items.find((item) => item.name === "乙");
  assert.equal(s2row.status, "approved", "排队者应自动递补为报名成功");

  const activity = await adminClient.get(`/api/activities/${activityId}`);
  assert.equal(activity.data.approvedSignupCount, 1);
});

test("请假：提交、重复提交拒绝、通过后保留名额、待审报名被取消", async () => {
  const created = await adminClient.post("/api/activities", activityPayload({ maxParticipants: 2 }));
  const activityId = created.data.id;
  const signup = await st1Client.post(`/api/activities/${activityId}/signup`);

  const leave = await st1Client.post(`/api/activities/${activityId}/leave`, { reason: "发烧住院" });
  assert.equal(leave.ok, true);
  assert.equal(leave.data.status, "pending");

  const duplicate = await st1Client.post(`/api/activities/${activityId}/leave`, { reason: "再请一次" });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.code, "LEAVE_EXISTS");

  const noReason = await st2Client.post(`/api/activities/${activityId}/leave`, { reason: "" });
  assert.equal(noReason.status, 409, "未报名的用户不能请假");

  const approveLeave = await adminClient.post(`/api/activities/${activityId}/registrations/${leave.data.registrationId}/review`, { decision: "approve" });
  assert.equal(approveLeave.data.status, "approved");

  const detail = await st1Client.get(`/api/activities/${activityId}`);
  assert.equal(detail.data.my.signup.status, "approved", "请假通过保留报名名额");
  assert.equal(detail.data.approvedSignupCount, 1);

  const pendingActivity = await adminClient.post("/api/activities", activityPayload({ needApproval: true }));
  const pendingSignup = await st3Client.post(`/api/activities/${pendingActivity.data.id}/signup`);
  assert.equal(pendingSignup.data.status, "pending");
  const pendingLeave = await st3Client.post(`/api/activities/${pendingActivity.data.id}/leave`, { reason: "冲突" });
  await adminClient.post(`/api/activities/${pendingActivity.data.id}/registrations/${pendingLeave.data.registrationId}/review`, { decision: "approve" });
  const after = await adminClient.get(`/api/activities/${pendingActivity.data.id}/registrations?type=signup`);
  assert.equal(after.data.items[0].status, "rejected", "请假通过后待审报名不再允许通过");
});

test("名单导出：管理员可导出并下载，普通成员拒绝", async () => {
  const created = await adminClient.post("/api/activities", activityPayload());
  const activityId = created.data.id;
  await st1Client.post(`/api/activities/${activityId}/signup`);

  const exported = await adminClient.get(`/api/activities/${activityId}/export`);
  assert.equal(exported.ok, true);
  assert.ok(exported.data.fileId);

  const download = await adminClient.get(`/api/files/${exported.data.fileId}`);
  assert.equal(download.status, 200);
  assert.equal(download.binary.subarray(0, 2).toString(), "PK", "应返回 xlsx 文件");

  const denied = await st2Client.get(`/api/files/${exported.data.fileId}`);
  assert.equal(denied.status, 403);
});

test("删除活动：开始前可删除；有订阅且微信未配置时保留活动", async () => {
  const plain = await adminClient.post("/api/activities", activityPayload());
  const deleted = await adminClient.del(`/api/activities/${plain.data.id}`);
  assert.equal(deleted.ok, true);
  const gone = await adminClient.get(`/api/activities/${plain.data.id}`);
  assert.equal(gone.status, 404);

  const withSubscriber = await adminClient.post("/api/activities", activityPayload({ needReminder: true }));
  const activityId = withSubscriber.data.id;
  await st2Client.post(`/api/activities/${activityId}/signup`);
  await st2Client.post(`/api/activities/${activityId}/subscribe`, { subscribed: true });
  const blocked = await adminClient.del(`/api/activities/${activityId}`);
  assert.equal(blocked.status, 503);
  assert.equal(blocked.code, "WECHAT_NOT_CONFIGURED");
  const kept = await adminClient.get(`/api/activities/${activityId}`);
  assert.equal(kept.status, 200, "发送失败时活动必须保留");
});

test("我的报名记录", async () => {
  const mine = await st1Client.get("/api/my/registrations");
  assert.equal(mine.ok, true);
  assert.ok(mine.data.items.length >= 1);
  assert.ok(mine.data.items[0].activity.title);
});
