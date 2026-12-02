import { Errors } from "../errors.js";
import { decryptSecret } from "../security.js";
import { createAlert } from "../services/alerts.js";
import { describeAiFailure } from "../services/plainErrors.js";

function recordRun(db, { node, trigger, lineId = null, promptVersionId = null, status, error = null, inputTokens = 0, outputTokens = 0, durationMs = 0 }) {
  const result = db.prepare(
    "INSERT INTO ai_runs (node, trigger_type, line_id, prompt_version_id, status, error, input_tokens, output_tokens, duration_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(node, trigger, lineId, promptVersionId, status, error, inputTokens, outputTokens, durationMs, Date.now());
  return Number(result.lastInsertRowid);
}

export function listAiRuns(db, { limit = 50 } = {}) {
  return db.prepare(
    `SELECT r.*, l.name AS line_name FROM ai_runs r LEFT JOIN ai_lines l ON l.id = r.line_id ORDER BY r.created_at DESC LIMIT ?`
  ).all(Math.min(Math.max(Number(limit) || 50, 1), 200)).map((row) => ({
    id: row.id,
    node: row.node,
    trigger: row.trigger_type,
    lineId: row.line_id,
    lineName: row.line_name,
    promptVersionId: row.prompt_version_id,
    status: row.status,
    error: row.error,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    durationMs: row.duration_ms,
    createdAt: row.created_at
  }));
}

export async function callChat(db, config, { node, trigger, messages, tools = null, promptVersionId = null, maxTokens = 1500, temperature = 0.3 }) {
  const lines = db.prepare("SELECT * FROM ai_lines WHERE enabled = 1 ORDER BY priority, id").all();
  if (!lines.length) throw Errors.aiUnavailable("尚未配置 AI 线路，请到管理后台添加线路");
  const now = Date.now();
  const candidates = lines.filter((line) => !(line.state === "cooldown" && line.cooldown_until && line.cooldown_until > now));
  if (!candidates.length) throw Errors.aiUnavailable("所有 AI 线路都在冷却中，请稍后再试");
  const failures = [];
  for (const line of candidates) {
    const startedAt = Date.now();
    const apiKey = decryptSecret(config.masterKey, line.api_key_enc);
    try {
      const response = await fetch(`${line.base_url.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: line.model,
          messages,
          ...(tools && tools.length ? { tools, tool_choice: "auto" } : {}),
          max_tokens: maxTokens,
          temperature
        }),
        signal: AbortSignal.timeout(config.ai.requestTimeoutMs)
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
      }
      const body = await response.json();
      const message = body.choices?.[0]?.message;
      if (!message) throw new Error("响应缺少 choices[0].message");
      const inputTokens = body.usage?.prompt_tokens || 0;
      const outputTokens = body.usage?.completion_tokens || 0;
      db.prepare(
        "UPDATE ai_lines SET consecutive_failures = 0, state = 'healthy', cooldown_until = NULL, last_error = NULL, total_calls = total_calls + 1, total_input_tokens = total_input_tokens + ?, total_output_tokens = total_output_tokens + ?, updated_at = ? WHERE id = ?"
      ).run(inputTokens, outputTokens, Date.now(), line.id);
      const runId = recordRun(db, {
        node,
        trigger,
        lineId: line.id,
        promptVersionId,
        status: "ok",
        inputTokens,
        outputTokens,
        durationMs: Date.now() - startedAt
      });
      return { message, lineId: line.id, runId, inputTokens, outputTokens };
    } catch (error) {
      const failureCount = line.consecutive_failures + 1;
      const enterCooldown = failureCount >= config.ai.failureThreshold;
      db.prepare(
        "UPDATE ai_lines SET consecutive_failures = ?, state = ?, cooldown_until = ?, last_error = ?, total_calls = total_calls + 1, updated_at = ? WHERE id = ?"
      ).run(
        failureCount,
        enterCooldown || line.state === "cooldown" ? (enterCooldown ? "cooldown" : line.state) : "healthy",
        enterCooldown ? Date.now() + config.ai.cooldownMs : line.cooldown_until,
        String(error.message).slice(0, 500),
        Date.now(),
        line.id
      );
      if (enterCooldown) {
        const cooldownMinutes = Math.round(config.ai.cooldownMs / 60000);
        createAlert(db, {
          level: "critical",
          source: "line",
          title: `AI 助手服务「${line.name}」连续 ${failureCount} 次没有回应，已自动改用其他服务`,
          body: `原因：${describeAiFailure(error.message)}。\n系统已经自动换到其他服务，不用你手动处理；大约 ${cooldownMinutes} 分钟后会自动尝试恢复原来的服务。\n如果一天里反复出现，建议检查这个 AI 服务的账户余额，或者把这条告警发给技术人员。`
        });
      }
      recordRun(db, {
        node,
        trigger,
        lineId: line.id,
        promptVersionId,
        status: "error",
        error: String(error.message).slice(0, 500),
        durationMs: Date.now() - startedAt
      });
      failures.push(`${line.name}：${error.message}`);
    }
  }
  throw Errors.aiUnavailable(`全部 AI 线路调用失败：${failures.join("；").slice(0, 300)}`);
}

export async function testLine(config, db, lineId) {
  const line = db.prepare("SELECT * FROM ai_lines WHERE id = ?").get(Number(lineId));
  if (!line) throw Errors.notFound("线路不存在");
  const apiKey = decryptSecret(config.masterKey, line.api_key_enc);
  const startedAt = Date.now();
  const response = await fetch(`${line.base_url.replace(/\/+$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: line.model,
      messages: [{ role: "user", content: "请只回复：连通正常" }],
      max_tokens: 20,
      temperature: 0
    }),
    signal: AbortSignal.timeout(config.ai.requestTimeoutMs)
  });
  if (!response.ok) {
    const text = await response.text();
    throw Errors.aiUnavailable(`线路测试失败：HTTP ${response.status} ${text.slice(0, 200)}`);
  }
  const body = await response.json();
  return { reply: body.choices?.[0]?.message?.content ?? "", durationMs: Date.now() - startedAt };
}
