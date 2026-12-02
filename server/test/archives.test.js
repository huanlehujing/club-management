import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestServer, loginAs } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

let ctx;
let adminClient;
let studentClient;
let activityId;

before(async () => {
  ctx = await startTestServer();
  const adminId = createAccount(ctx.db, { studentId: "20264001", name: "社长", className: "一班", password: "club-pass-123", mustChangePassword: false });
  createAccount(ctx.db, { studentId: "20264002", name: "成员", className: "二班", password: "user-pass-123", mustChangePassword: false });
  const club = ctx.db.prepare("INSERT INTO clubs (name, description, status, created_at, updated_at) VALUES ('摄影社', '', 'active', ?, ?)").run(Date.now(), Date.now());
  const clubId = Number(club.lastInsertRowid);
  ctx.db.prepare("INSERT INTO memberships (club_id, account_id, role, created_at, updated_at) VALUES (?, ?, 'admin', ?, ?)").run(clubId, adminId, Date.now(), Date.now());

  adminClient = await loginAs(ctx.base, "20264001", "club-pass-123");
  studentClient = await loginAs(ctx.base, "20264002", "user-pass-123");

  const now = Date.now();
  const created = await adminClient.post("/api/activities", {
    title: "已结束的活动",
    content: "x",
    location: "x",
    startTime: now - 3 * 3600 * 1000,
    endTime: now - 3600 * 1000,
    registrationDeadline: now - 4 * 3600 * 1000,
    maxParticipants: 10,
    needApproval: false,
    needReminder: false,
    hostClubIds: [clubId]
  });
  activityId = created.data.id;
});

after(async () => {
  await ctx.stop();
});

test("活动未标记结束前不能上传回顾", async () => {
  const form = new FormData();
  form.append("summary", "总结");
  form.append("photos", new Blob([PNG_1PX], { type: "image/png" }), "a.png");
  const result = await adminClient.send(`/api/archives/${activityId}`, form, "PUT");
  assert.equal(result.status, 409);
  assert.equal(result.code, "ACTIVITY_NOT_FINISHED");
});

test("标记结束后可上传照片与总结，普通用户可查看", async () => {
  const finish = await adminClient.patch(`/api/activities/${activityId}`, { status: "finished" });
  assert.equal(finish.ok, true, JSON.stringify(finish));

  const form = new FormData();
  form.append("summary", "这次外拍收获很大");
  form.append("photos", new Blob([PNG_1PX], { type: "image/png" }), "a.png");
  const upload = await adminClient.send(`/api/archives/${activityId}`, form, "PUT");
  assert.equal(upload.ok, true, JSON.stringify(upload));
  assert.equal(upload.data.photoIds.length, 1);

  const form2 = new FormData();
  form2.append("summary", "补充两张");
  form2.append("photos", new Blob([PNG_1PX], { type: "image/png" }), "b.png");
  form2.append("photos", new Blob([PNG_1PX], { type: "image/png" }), "c.png");
  const upload2 = await adminClient.send(`/api/archives/${activityId}`, form2, "PUT");
  assert.equal(upload2.data.photoIds.length, 3);

  const list = await studentClient.get("/api/archives");
  assert.ok(list.data.items.some((item) => item.activityId === activityId));

  const detail = await studentClient.get(`/api/archives/${activityId}`);
  assert.equal(detail.data.summary, "补充两张");
  assert.equal(detail.data.photos.length, 3);

  const photo = await studentClient.get(`/api/files/${detail.data.photos[0].fileId}`);
  assert.equal(photo.status, 200);
  assert.equal(photo.binary.subarray(1, 4).toString(), "PNG");

  const forbidden = await studentClient.send(`/api/archives/${activityId}`, (() => {
    const form3 = new FormData();
    form3.append("summary", "我也来");
    return form3;
  })(), "PUT");
  assert.equal(forbidden.status, 403);
});
