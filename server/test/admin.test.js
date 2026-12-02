import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { startTestServer, loginAs, makeClient } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";
import { createAlert } from "../src/services/alerts.js";
import { runBackup, listBackups } from "../src/services/backup.js";
import { sendActivityReminders } from "../src/services/subscriptions.js";

let ctx;
let superClient;

before(async () => {
  ctx = await startTestServer();
  createAccount(ctx.db, { studentId: "90000001", name: "超管", className: "教师", password: "admin-pass-123", mustChangePassword: false, role: "super_admin" });
  superClient = await loginAs(ctx.base, "90000001", "admin-pass-123");
});

after(async () => {
  await ctx.stop();
});

test("新生名单导入：创建账号、跳过重复、返回冲突行", async () => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("新生");
  sheet.addRow(["学号", "姓名", "班级"]);
  sheet.addRow(["20263001", "新生一", "计科1班"]);
  sheet.addRow(["20263002", "新生二", "计科2班"]);
  sheet.addRow(["", "缺学号", "计科3班"]);
  const buffer = await workbook.xlsx.writeBuffer();

  const form = new FormData();
  form.append("file", new Blob([buffer]), "students.xlsx");
  const result = await superClient.send("/api/admin/students/import", form, "POST");
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.created.length, 2);
  assert.equal(result.data.conflicts.length, 1);

  const login = await makeClient(ctx.base).post("/api/auth/login", { studentId: "20263001", password: "123456" });
  assert.equal(login.ok, true);
  assert.equal(login.data.mustChangePassword, true);

  const form2 = new FormData();
  form2.append("file", new Blob([buffer]), "students.xlsx");
  const again = await superClient.send("/api/admin/students/import", form2, "POST");
  assert.equal(again.data.created.length, 0);
  assert.equal(again.data.skipped.length, 2);
});

test("管理员重置密码：回到初始密码并强制改密", async () => {
  const accountId = createAccount(ctx.db, { studentId: "20263100", name: "忘密码", className: "计科4班", password: "old-pass-123", mustChangePassword: false });
  const reset = await superClient.post(`/api/admin/accounts/${accountId}/reset-password`);
  assert.equal(reset.ok, true);
  const login = await makeClient(ctx.base).post("/api/auth/login", { studentId: "20263100", password: "123456" });
  assert.equal(login.ok, true);
  assert.equal(login.data.mustChangePassword, true);
});

test("监控面板返回四个区块的数据", async () => {
  const dashboard = await superClient.get("/api/admin/dashboard");
  assert.equal(dashboard.ok, true);
  const data = dashboard.data;
  assert.ok(data.web.requests24h >= 1);
  assert.ok(Array.isArray(data.web.slowestPaths));
  assert.ok(Array.isArray(data.ai.lines));
  assert.ok(data.business.accounts >= 3);
  assert.ok(Array.isArray(data.backups.items));
  assert.ok(typeof data.alerts.openCount === "number");
  assert.ok(Array.isArray(data.upcoming));
  assert.equal(typeof data.flags.wechatConfigured, "boolean");
});

test("告警列表与状态处理", async () => {
  const alertId = createAlert(ctx.db, { level: "warning", source: "test", title: "测试告警", body: "内容" });
  const list = await superClient.get("/api/admin/alerts?status=open");
  assert.ok(list.data.items.some((item) => item.id === alertId));
  const resolve = await superClient.post(`/api/admin/alerts/${alertId}/status`, { status: "resolved" });
  assert.equal(resolve.ok, true);
  const open = await superClient.get("/api/admin/alerts?status=open");
  assert.ok(!open.data.items.some((item) => item.id === alertId));
});

test("备份：生成文件、保留 7 份、可下载", async () => {
  const base = Date.now() - 10 * 24 * 3600 * 1000;
  for (let index = 0; index < 8; index += 1) {
    runBackup(ctx.db, ctx.config, base + index * 24 * 3600 * 1000);
  }
  const items = listBackups(ctx.db);
  assert.equal(items.length, 7);
  const latest = items[0];
  assert.ok(fs.existsSync(path.join(ctx.config.backupsDir, latest.fileName)));

  const manual = await superClient.post("/api/admin/backups");
  assert.equal(manual.ok, true);

  const list2 = await superClient.get("/api/admin/backups");
  const newest = list2.data.items[0];
  const file = await superClient.get(`/api/admin/backups/${newest.id}/download`);
  assert.equal(file.status, 200);
  assert.equal(file.binary.subarray(0, 15).toString(), "SQLite format 3");
});

test("接口令牌：只读令牌不能写，吊销后失效", async () => {
  const created = await superClient.post("/api/admin/api-tokens", { name: "只读巡检", scope: "read" });
  assert.equal(created.ok, true);
  const token = created.data.token;
  assert.ok(token.startsWith("sk_club_"));

  const robot = makeClient(ctx.base);
  robot.state.token = token;
  const metrics = await robot.get("/api/admin/metrics");
  assert.equal(metrics.ok, true);

  const writeAttempt = await robot.post("/api/admin/api-tokens", { name: "x", scope: "read" });
  assert.equal(writeAttempt.status, 403);

  const general = await robot.get("/api/clubs");
  assert.equal(general.status, 403);

  const revoke = await superClient.del(`/api/admin/api-tokens/${created.data.id}`);
  assert.equal(revoke.ok, true);
  const afterRevoke = await robot.get("/api/admin/metrics");
  assert.equal(afterRevoke.status, 401);
});

test("提醒任务在微信未配置时只写一条告警", async () => {
  const now = Date.now();
  const club = ctx.db.prepare("INSERT INTO clubs (name, description, status, created_at, updated_at) VALUES ('临时社', '', 'active', ?, ?)").run(now, now);
  const created = await superClient.post("/api/activities", {
    title: "一小时后开始",
    content: "x",
    location: "x",
    startTime: now + 60 * 60 * 1000,
    endTime: now + 2 * 60 * 60 * 1000,
    registrationDeadline: now + 30 * 60 * 1000,
    maxParticipants: 10,
    needApproval: false,
    needReminder: true,
    hostClubIds: [Number(club.lastInsertRowid)]
  });
  assert.equal(created.ok, true, JSON.stringify(created));
  const activityId = created.data.id;

  const accountId = ctx.db.prepare("SELECT id FROM accounts WHERE student_id = '90000001'").get().id;
  ctx.db.prepare("INSERT INTO subscriptions (activity_id, account_id, subscribed, consumed, created_at, updated_at) VALUES (?, ?, 1, 0, ?, ?)").run(activityId, accountId, now, now);

  await sendActivityReminders(ctx.db, ctx.config);
  const countFirst = ctx.db.prepare("SELECT COUNT(*) AS c FROM alerts WHERE source = 'job' AND title = '微信提醒还没有开通'").get().c;
  assert.equal(countFirst, 1);
  await sendActivityReminders(ctx.db, ctx.config);
  const countSecond = ctx.db.prepare("SELECT COUNT(*) AS c FROM alerts WHERE source = 'job' AND title = '微信提醒还没有开通'").get().c;
  assert.equal(countSecond, 1, "12 小时内不重复写告警");
});
