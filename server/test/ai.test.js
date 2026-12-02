import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startTestServer, loginAs } from "./helpers.js";
import { createAccount } from "../src/services/accounts.js";

function startFakeAi(initialMode = "fail") {
  const state = { mode: initialMode, hits: 0, responses: [] };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
    });
    req.on("end", () => {
      state.hits += 1;
      if (state.responses.length > 0) {
        const next = state.responses.shift();
        if (next.status && next.status !== 200) {
          res.writeHead(next.status);
          res.end("fake error");
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(next.body));
        return;
      }
      if (state.mode === "fail") {
        res.writeHead(500);
        res.end("fake 500");
        return;
      }
      let body = {};
      try {
        body = JSON.parse(raw);
      } catch {
        body = {};
      }
      const firstContent = String(body.messages?.[0]?.content ?? "");
      const content = firstContent.includes("运维巡检员")
        ? JSON.stringify({ report: "今天一切正常。", findings: [] })
        : "连通正常";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content } }], usage: { prompt_tokens: 80, completion_tokens: 20 } }));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, () => {
      resolve({
        state,
        base: `http://127.0.0.1:${server.address().port}`,
        close: () => new Promise((done) => server.close(done))
      });
    });
  });
}

function completion(content, toolCalls = null) {
  const message = { role: "assistant", content };
  if (toolCalls) message.tool_calls = toolCalls;
  return { choices: [{ message }], usage: { prompt_tokens: 50, completion_tokens: 10 } };
}

let ctx;
let superClient;
let studentClient;
let pendingRegistrationId;
let primaryFake;
let backupFake;
let primaryLineId;

before(async () => {
  ctx = await startTestServer();
  primaryFake = await startFakeAi("fail");
  backupFake = await startFakeAi("ok");

  createAccount(ctx.db, { studentId: "90000001", name: "超管", className: "教师", password: "admin-pass-123", mustChangePassword: false, role: "super_admin" });
  const studentId = createAccount(ctx.db, { studentId: "20262001", name: "甲同学", className: "一班", password: "user-pass-123", mustChangePassword: false });
  superClient = await loginAs(ctx.base, "90000001", "admin-pass-123");
  studentClient = await loginAs(ctx.base, "20262001", "user-pass-123");

  const club = ctx.db
    .prepare("INSERT INTO clubs (name, description, status, created_at, updated_at) VALUES ('AI社', '', 'active', ?, ?)")
    .run(Date.now(), Date.now());
  const clubId = Number(club.lastInsertRowid);

  const now = Date.now();
  const activity = await superClient.post("/api/activities", {
    title: "审核测试活动",
    content: "x",
    location: "x",
    startTime: now + 2 * 24 * 3600 * 1000,
    endTime: now + 2 * 24 * 3600 * 1000 + 3600000,
    registrationDeadline: now + 24 * 3600 * 1000,
    maxParticipants: 10,
    needApproval: true,
    needReminder: false,
    hostClubIds: [clubId]
  });
  const signup = await studentClient.post(`/api/activities/${activity.data.id}/signup`);
  pendingRegistrationId = signup.data.registrationId;
  assert.equal(signup.data.status, "pending");

  const primary = await superClient.post("/api/admin/ai/lines", {
    name: "主线路",
    baseUrl: primaryFake.base,
    model: "deepseek-chat",
    apiKey: "sk-test-key-0001",
    priority: 1
  });
  primaryLineId = primary.data.id;
  await superClient.post("/api/admin/ai/lines", {
    name: "备用线路",
    baseUrl: backupFake.base,
    model: "deepseek-chat",
    apiKey: "sk-test-key-0002",
    priority: 2
  });

  const patrolPrompts = await superClient.get("/api/admin/ai/prompts?node=patrol");
  await superClient.post(`/api/admin/ai/prompts/${patrolPrompts.data.items[0].id}/publish`, { rolloutPercent: 100 });
  const assistantPrompts = await superClient.get("/api/admin/ai/prompts?node=assistant");
  await superClient.post(`/api/admin/ai/prompts/${assistantPrompts.data.items[0].id}/publish`, { rolloutPercent: 100 });
});

after(async () => {
  await primaryFake.close();
  await backupFake.close();
  await ctx.stop();
});

test("线路密钥加密存储且只显示尾号", async () => {
  const row = ctx.db.prepare("SELECT * FROM ai_lines WHERE id = ?").get(primaryLineId);
  assert.ok(row.api_key_enc.length > 20);
  assert.ok(!row.api_key_enc.includes("sk-test-key-0001"));
  assert.equal(row.api_key_hint, "……0001");
});

test("巡检：主线路失败 3 次进入冷却并切换备用线路", async () => {
  const first = await superClient.post("/api/admin/ai/patrol");
  assert.equal(first.ok, true);
  assert.equal(first.data.report, "今天一切正常。");

  const second = await superClient.post("/api/admin/ai/patrol");
  assert.equal(second.ok, true);
  const third = await superClient.post("/api/admin/ai/patrol");
  assert.equal(third.ok, true);

  const line = ctx.db.prepare("SELECT * FROM ai_lines WHERE id = ?").get(primaryLineId);
  assert.equal(line.state, "cooldown");
  assert.equal(line.consecutive_failures, 3);
  assert.ok(line.cooldown_until > Date.now());

  const alert = ctx.db.prepare("SELECT * FROM alerts WHERE source = 'line' AND level = 'critical' ORDER BY id DESC LIMIT 1").get();
  assert.ok(alert.title.includes("没有回应"));
  assert.ok(alert.body.includes("自动换到其他服务"));
  assert.ok(!alert.body.includes("HTTP"), "告警正文不出现技术错误原文");

  const failHitsBefore = primaryFake.state.hits;
  const fourth = await superClient.post("/api/admin/ai/patrol");
  assert.equal(fourth.ok, true);
  assert.equal(primaryFake.state.hits, failHitsBefore, "冷却期间不再请求主线路");
});

test("冷却到期后自动回头试主线路，恢复后清零", async () => {
  primaryFake.state.mode = "ok";
  ctx.db.prepare("UPDATE ai_lines SET cooldown_until = ? WHERE id = ?").run(Date.now() - 1000, primaryLineId);

  const result = await superClient.post("/api/admin/ai/patrol");
  assert.equal(result.ok, true);

  const line = ctx.db.prepare("SELECT * FROM ai_lines WHERE id = ?").get(primaryLineId);
  assert.equal(line.state, "healthy");
  assert.equal(line.consecutive_failures, 0);
});

test("管理辅助：工具调用生成待确认操作，确认后执行并写审计", async () => {
  primaryFake.state.responses.push(
    {
      status: 200,
      body: completion(null, [
        {
          id: "call_1",
          type: "function",
          function: {
            name: "propose_operation",
            arguments: JSON.stringify({
              action: "review_registration",
              params: { registrationId: pendingRegistrationId, decision: "approve" },
              summary: "通过甲同学的报名"
            })
          }
        }
      ])
    },
    { status: 200, body: completion("已生成待确认操作，请在待确认清单确认。") }
  );

  const chat = await superClient.post("/api/admin/ai/chat", { messages: [{ role: "user", content: "把甲同学的报名通过" }] });
  assert.equal(chat.ok, true, JSON.stringify(chat));
  assert.ok(chat.data.reply.includes("待确认"));
  assert.equal(chat.data.pendingOps.length, 1);

  const pendingList = await superClient.get("/api/admin/ai/pending-ops");
  assert.equal(pendingList.data.items.length, 1);
  const op = pendingList.data.items[0];
  assert.equal(op.action, "review_registration");

  const pendingRegistration = ctx.db.prepare("SELECT status FROM registrations WHERE id = ?").get(pendingRegistrationId);
  assert.equal(pendingRegistration.status, "pending", "确认前不能改数据");

  const confirm = await superClient.post(`/api/admin/ai/pending-ops/${op.id}/confirm`);
  assert.equal(confirm.ok, true, JSON.stringify(confirm));
  const after = ctx.db.prepare("SELECT status FROM registrations WHERE id = ?").get(pendingRegistrationId);
  assert.equal(after.status, "approved");

  const audit = ctx.db.prepare("SELECT * FROM audit_logs WHERE action = 'confirmed:review_registration' ORDER BY id DESC LIMIT 1").get();
  assert.ok(audit);

  const repeat = await superClient.post(`/api/admin/ai/pending-ops/${op.id}/confirm`);
  assert.equal(repeat.status, 409);
});

test("提示词灰度发布：新版本按比例分给部分请求", async () => {
  const created = await superClient.post("/api/admin/ai/prompts", { node: "assistant", content: "这是第二版管理辅助提示词" });
  assert.equal(created.ok, true);
  const publish = await superClient.post(`/api/admin/ai/prompts/${created.data.id}/publish`, { rolloutPercent: 30 });
  assert.equal(publish.ok, true);

  const list = await superClient.get("/api/admin/ai/prompts?node=assistant");
  const candidate = list.data.items.find((item) => item.version === 2);
  const primary = list.data.items.find((item) => item.isPrimary);
  assert.equal(candidate.status, "published");
  assert.equal(candidate.isPrimary, false);
  assert.equal(candidate.rolloutPercent, 30);
  assert.ok(primary);
});

test("AI 调用日志与线路测试", async () => {
  const runs = await superClient.get("/api/admin/ai/runs");
  assert.ok(runs.data.items.length > 0);
  assert.ok(runs.data.items.some((run) => run.status === "error"));
  assert.ok(runs.data.items.some((run) => run.status === "ok"));

  const lines = await superClient.get("/api/admin/ai/lines");
  const backupLine = lines.data.items.find((line) => line.name === "备用线路");
  const testResult = await superClient.post(`/api/admin/ai/lines/${backupLine.id}/test`);
  assert.equal(testResult.ok, true);
  assert.equal(testResult.data.reply, "连通正常");
});
