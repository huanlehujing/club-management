import { Router } from "express";
import { Errors } from "../errors.js";
import { writeAudit } from "../audit.js";
import { encryptSecret } from "../security.js";
import { listAiRuns, testLine } from "../ai/lineManager.js";
import { runAssistant, runPatrol } from "../ai/workflow.js";
import { listPromptVersions, createPromptVersion, publishPromptVersion } from "../ai/prompts.js";
import { listPendingOps, confirmPendingOp, rejectPendingOp } from "../ai/pendingOps.js";

function lineView(row) {
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.base_url,
    model: row.model,
    priority: row.priority,
    enabled: Boolean(row.enabled),
    state: row.state,
    consecutiveFailures: row.consecutive_failures,
    cooldownUntil: row.cooldown_until,
    lastError: row.last_error,
    totalCalls: row.total_calls,
    totalInputTokens: row.total_input_tokens,
    totalOutputTokens: row.total_output_tokens,
    priceInputPerMillion: row.price_input_per_million,
    priceOutputPerMillion: row.price_output_per_million,
    apiKeyHint: row.api_key_hint,
    createdAt: row.created_at
  };
}

function validateLineInput(input, { partial = false } = {}) {
  const check = {
    name: input.name !== undefined,
    baseUrl: input.baseUrl !== undefined,
    model: input.model !== undefined,
    apiKey: input.apiKey !== undefined
  };
  if (!partial && (!check.name || !check.baseUrl || !check.model || !check.apiKey)) {
    throw Errors.validation("请填写线路名称、接口地址、模型名称和 API Key");
  }
  if (check.name) {
    const name = String(input.name).trim();
    if (!name || name.length > 40) throw Errors.validation("线路名称长度应为 1 至 40 个字符");
    input.name = name;
  }
  if (check.baseUrl) {
    const baseUrl = String(input.baseUrl).trim();
    let parsed = null;
    try {
      parsed = new URL(baseUrl);
    } catch {
      parsed = null;
    }
    if (!parsed || !["http:", "https:"].includes(parsed.protocol)) throw Errors.validation("接口地址必须是 http 或 https 开头");
    input.baseUrl = baseUrl;
  }
  if (check.model) {
    const model = String(input.model).trim();
    if (!model || model.length > 60) throw Errors.validation("模型名称长度应为 1 至 60 个字符");
    input.model = model;
  }
  if (check.apiKey) {
    const apiKey = String(input.apiKey).trim();
    if (apiKey.length < 8) throw Errors.validation("API Key 长度不足");
    input.apiKey = apiKey;
  }
}

export function aiAdminRouter({ db, config }) {
  const router = Router();
  const adminActor = (req) => req.account || { id: null, role: "super_admin", name: "接口令牌" };

  router.get("/ai/lines", (req, res) => {
    const rows = db.prepare("SELECT * FROM ai_lines ORDER BY priority, id").all();
    res.json({ ok: true, data: { items: rows.map(lineView) } });
  });

  router.post("/ai/lines", (req, res) => {
    const input = { ...(req.body || {}) };
    validateLineInput(input);
    const priority = input.priority === undefined ? (db.prepare("SELECT COALESCE(MAX(priority), 0) AS p FROM ai_lines").get().p + 1) : Number(input.priority);
    if (!Number.isInteger(priority) || priority < 1 || priority > 100) throw Errors.validation("优先顺序应为 1 至 100 的整数");
    const priceIn = input.priceInputPerMillion === undefined ? 0 : Number(input.priceInputPerMillion);
    const priceOut = input.priceOutputPerMillion === undefined ? 0 : Number(input.priceOutputPerMillion);
    if (!Number.isFinite(priceIn) || priceIn < 0 || !Number.isFinite(priceOut) || priceOut < 0) {
      throw Errors.validation("价格参数必须是不小于 0 的数字（每百万 token）");
    }
    const now = Date.now();
    const result = db.prepare(
      `INSERT INTO ai_lines (name, base_url, model, api_key_enc, api_key_hint, priority, enabled, price_input_per_million, price_output_per_million, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.name,
      input.baseUrl,
      input.model,
      encryptSecret(config.masterKey, input.apiKey),
      `……${input.apiKey.slice(-4)}`,
      priority,
      input.enabled === false ? 0 : 1,
      priceIn,
      priceOut,
      now,
      now
    );
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "create_ai_line", target: `ai_line:${result.lastInsertRowid}` });
    res.json({ ok: true, data: { id: Number(result.lastInsertRowid) } });
  });

  router.patch("/ai/lines/:id", (req, res) => {
    const row = db.prepare("SELECT * FROM ai_lines WHERE id = ?").get(Number(req.params.id));
    if (!row) throw Errors.notFound("线路不存在");
    const input = { ...(req.body || {}) };
    validateLineInput(input, { partial: true });
    const updates = [];
    const params = [];
    if (input.name !== undefined) {
      updates.push("name = ?");
      params.push(input.name);
    }
    if (input.baseUrl !== undefined) {
      updates.push("base_url = ?");
      params.push(input.baseUrl);
    }
    if (input.model !== undefined) {
      updates.push("model = ?");
      params.push(input.model);
    }
    if (input.apiKey !== undefined) {
      updates.push("api_key_enc = ?", "api_key_hint = ?");
      params.push(encryptSecret(config.masterKey, input.apiKey), `……${input.apiKey.slice(-4)}`);
    }
    if (input.priority !== undefined) {
      const priority = Number(input.priority);
      if (!Number.isInteger(priority) || priority < 1 || priority > 100) throw Errors.validation("优先顺序应为 1 至 100 的整数");
      updates.push("priority = ?");
      params.push(priority);
    }
    if (input.enabled !== undefined) {
      if (typeof input.enabled !== "boolean") throw Errors.validation("启用状态必须是布尔值");
      updates.push("enabled = ?");
      params.push(input.enabled ? 1 : 0);
    }
    if (input.priceInputPerMillion !== undefined) {
      const price = Number(input.priceInputPerMillion);
      if (!Number.isFinite(price) || price < 0) throw Errors.validation("输入价格必须是不小于 0 的数字");
      updates.push("price_input_per_million = ?");
      params.push(price);
    }
    if (input.priceOutputPerMillion !== undefined) {
      const price = Number(input.priceOutputPerMillion);
      if (!Number.isFinite(price) || price < 0) throw Errors.validation("输出价格必须是不小于 0 的数字");
      updates.push("price_output_per_million = ?");
      params.push(price);
    }
    if (input.resetCooldown === true) {
      updates.push("state = 'healthy'", "consecutive_failures = 0", "cooldown_until = NULL");
    }
    if (!updates.length) throw Errors.validation("没有需要修改的内容");
    updates.push("updated_at = ?");
    params.push(Date.now(), row.id);
    db.prepare(`UPDATE ai_lines SET ${updates.join(", ")} WHERE id = ?`).run(...params);
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "update_ai_line", target: `ai_line:${row.id}`, detail: Object.keys(input) });
    res.json({ ok: true, data: {} });
  });

  router.delete("/ai/lines/:id", (req, res) => {
    const row = db.prepare("SELECT id FROM ai_lines WHERE id = ?").get(Number(req.params.id));
    if (!row) throw Errors.notFound("线路不存在");
    db.prepare("DELETE FROM ai_lines WHERE id = ?").run(row.id);
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "delete_ai_line", target: `ai_line:${row.id}` });
    res.json({ ok: true, data: {} });
  });

  router.post("/ai/lines/:id/test", async (req, res) => {
    const row = db.prepare("SELECT id FROM ai_lines WHERE id = ?").get(Number(req.params.id));
    if (!row) throw Errors.notFound("线路不存在");
    const result = await testLine(config, db, row.id);
    db.prepare("UPDATE ai_lines SET state = 'healthy', consecutive_failures = 0, cooldown_until = NULL, last_error = NULL, updated_at = ? WHERE id = ?").run(
      Date.now(),
      row.id
    );
    res.json({ ok: true, data: result });
  });

  router.get("/ai/runs", (req, res) => {
    res.json({ ok: true, data: { items: listAiRuns(db, { limit: req.query.limit }) } });
  });

  router.post("/ai/patrol", async (req, res) => {
    const data = await runPatrol(db, config, { trigger: "manual" });
    res.json({ ok: true, data });
  });

  router.get("/ai/prompts", (req, res) => {
    const node = ["patrol", "assistant"].includes(req.query.node) ? req.query.node : null;
    res.json({ ok: true, data: { items: listPromptVersions(db, node) } });
  });

  router.post("/ai/prompts", (req, res) => {
    const { node, content } = req.body || {};
    const result = createPromptVersion(db, adminActor(req), { node, content });
    res.json({ ok: true, data: result });
  });

  router.post("/ai/prompts/:id/publish", (req, res) => {
    const { rolloutPercent } = req.body || {};
    publishPromptVersion(db, adminActor(req), req.params.id, rolloutPercent);
    res.json({ ok: true, data: {} });
  });

  router.post("/ai/chat", async (req, res) => {
    const { messages } = req.body || {};
    const data = await runAssistant(db, config, adminActor(req), { messages });
    res.json({ ok: true, data });
  });

  router.get("/ai/pending-ops", (req, res) => {
    const status = ["pending", "executed", "rejected", "all"].includes(req.query.status) ? req.query.status : "pending";
    res.json({ ok: true, data: { items: listPendingOps(db, status) } });
  });

  router.post("/ai/pending-ops/:id/confirm", async (req, res) => {
    const data = await confirmPendingOp(db, config, adminActor(req), req.params.id);
    res.json({ ok: true, data });
  });

  router.post("/ai/pending-ops/:id/reject", (req, res) => {
    rejectPendingOp(db, adminActor(req), req.params.id);
    res.json({ ok: true, data: {} });
  });

  return router;
}
