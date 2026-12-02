import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestServer, loginAs, makeClient } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";

let ctx;
let superId;
let adminId;
let st1Id;
let st2Id;
let clubId;
let superClient;
let adminClient;
let st1Client;
let st2Client;

before(async () => {
  ctx = await startTestServer();
  superId = createAccount(ctx.db, { studentId: "90000001", name: "超管", className: "教师", password: "admin-pass-123", mustChangePassword: false, role: "super_admin" });
  adminId = createAccount(ctx.db, { studentId: "20261001", name: "摄影社长", className: "数媒1班", password: "club-pass-123", mustChangePassword: false });
  st1Id = createAccount(ctx.db, { studentId: "20261002", name: "王五", className: "数媒2班", password: "user-pass-123", mustChangePassword: false });
  st2Id = createAccount(ctx.db, { studentId: "20261003", name: "赵六", className: "数媒3班", password: "user-pass-123", mustChangePassword: false });
  superClient = await loginAs(ctx.base, "90000001", "admin-pass-123");
  adminClient = await loginAs(ctx.base, "20261001", "club-pass-123");
  st1Client = await loginAs(ctx.base, "20261002", "user-pass-123");
  st2Client = await loginAs(ctx.base, "20261003", "user-pass-123");
});

after(async () => {
  await ctx.stop();
});

test("社团：创建、申请、审核、任命管理员", async () => {
  const created = await superClient.post("/api/admin/clubs", { name: "摄影社", description: "记录校园" });
  assert.equal(created.ok, true);
  clubId = created.data.id;

  const join = await adminClient.post(`/api/clubs/${clubId}/join`);
  assert.equal(join.ok, true);

  const detailBefore = await adminClient.get(`/api/clubs/${clubId}`);
  assert.equal(detailBefore.data.myRole, null);

  const requests = await superClient.get(`/api/clubs/${clubId}/requests`);
  assert.equal(requests.data.items.length, 1);
  assert.equal(requests.data.items[0].name, "摄影社长");

  const review = await superClient.post(`/api/clubs/${clubId}/requests/${requests.data.items[0].id}/review`, { decision: "approve" });
  assert.equal(review.ok, true);

  const detailAfter = await adminClient.get(`/api/clubs/${clubId}`);
  assert.equal(detailAfter.data.myRole, "member");

  const again = await adminClient.post(`/api/clubs/${clubId}/join`);
  assert.equal(again.status, 409);
  assert.equal(again.code, "ALREADY_MEMBER");

  const setRole = await superClient.post(`/api/admin/clubs/${clubId}/members/${adminId}/role`, { role: "admin" });
  assert.equal(setRole.ok, true);

  const members = await adminClient.get(`/api/clubs/${clubId}/members`);
  assert.equal(members.data.items[0].role, "admin");

  const forbidden = await st1Client.get(`/api/clubs/${clubId}/requests`);
  assert.equal(forbidden.status, 403);

  const myMemberships = await adminClient.get("/api/my/memberships");
  assert.equal(myMemberships.data.items.length, 1);
  assert.equal(myMemberships.data.items[0].role, "admin");

  const rejected = await st1Client.post(`/api/clubs/${clubId}/join`);
  assert.equal(rejected.ok, true);
  const pending = await adminClient.get(`/api/clubs/${clubId}/requests`);
  const request = pending.data.items.find((item) => item.name === "王五");
  const rejectResult = await adminClient.post(`/api/clubs/${clubId}/requests/${request.id}/review`, { decision: "reject" });
  assert.equal(rejectResult.ok, true);
  const retry = await st1Client.post(`/api/clubs/${clubId}/join`);
  assert.equal(retry.ok, true, "被拒绝后可以重新提交");
});
