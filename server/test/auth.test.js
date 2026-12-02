import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startTestServer, makeClient } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";

let ctx;

before(async () => {
  ctx = await startTestServer();
});

after(async () => {
  await ctx.stop();
});

test("登录：错误密码返回统一提示", async () => {
  createAccount(ctx.db, { studentId: "20260001", name: "张三", className: "计科1班", password: "123456" });
  const client = makeClient(ctx.base);
  const wrong = await client.post("/api/auth/login", { studentId: "20260001", password: "bad" });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.code, "LOGIN_FAILED");
  assert.equal(wrong.message, "账号或密码错误");

  const missing = await client.post("/api/auth/login", { studentId: "99999999", password: "123456" });
  assert.equal(missing.status, 401);
  assert.equal(missing.message, "账号或密码错误");
});

test("登录：首次登录强制改密，改密后才能访问业务接口", async () => {
  const client = makeClient(ctx.base);
  const login = await client.post("/api/auth/login", { studentId: "20260001", password: "123456" });
  assert.equal(login.ok, true);
  assert.equal(login.data.mustChangePassword, true);
  assert.ok(client.state.cookie, "应设置会话 Cookie");

  const blocked = await client.get("/api/clubs");
  assert.equal(blocked.status, 403);
  assert.equal(blocked.code, "MUST_CHANGE_PASSWORD");

  const weak = await client.post("/api/auth/change-password", { currentPassword: "123456", newPassword: "123456" });
  assert.equal(weak.status, 400);
  assert.equal(weak.code, "VALIDATION_FAILED");

  const changed = await client.post("/api/auth/change-password", { currentPassword: "123456", newPassword: "my-secret-pass" });
  assert.equal(changed.ok, true);

  const clubs = await client.get("/api/clubs");
  assert.equal(clubs.ok, true);

  const me = await client.get("/api/auth/me");
  assert.equal(me.data.account.mustChangePassword, false);

  const again = await makeClient(ctx.base).post("/api/auth/login", { studentId: "20260001", password: "my-secret-pass" });
  assert.equal(again.ok, true);
  assert.equal(again.data.mustChangePassword, false);
});

test("资料修改与学号唯一性", async () => {
  createAccount(ctx.db, { studentId: "20260002", name: "李四", className: "计科2班", password: "pass-123456", mustChangePassword: false });
  const other = makeClient(ctx.base);
  await other.post("/api/auth/login", { studentId: "20260002", password: "pass-123456" });

  const client = makeClient(ctx.base);
  await client.post("/api/auth/login", { studentId: "20260001", password: "my-secret-pass" });
  const ok = await client.put("/api/profile", { name: "张三三", studentId: "20260001", className: "计科1班" });
  assert.equal(ok.ok, true);
  assert.equal(ok.data.account.name, "张三三");

  const conflict = await client.put("/api/profile", { name: "张三", studentId: "20260002", className: "计科1班" });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.code, "STUDENT_ID_TAKEN");
});
