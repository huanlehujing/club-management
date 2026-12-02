import { ApiError, Errors } from "../errors.js";
import { writeAudit } from "../audit.js";
import { PATROL_PROMPT_V1, ASSISTANT_PROMPT_V1 } from "./defaultPrompts.js";

export const PROMPT_NODES = ["patrol", "assistant"];

export function seedPrompts(db) {
  const count = db.prepare("SELECT COUNT(*) AS c FROM prompt_versions").get().c;
  if (count > 0) return;
  const now = Date.now();
  const defaults = { patrol: PATROL_PROMPT_V1, assistant: ASSISTANT_PROMPT_V1 };
  for (const [node, content] of Object.entries(defaults)) {
    db.prepare(
      "INSERT INTO prompt_versions (node, version, content, status, is_primary, rollout_percent, created_at) VALUES (?, 1, ?, 'draft', 0, 100, ?)"
    ).run(node, content, now);
  }
}

export function resolvePrompt(db, node) {
  const versions = db.prepare("SELECT * FROM prompt_versions WHERE node = ? AND status = 'published' ORDER BY version DESC").all(node);
  if (!versions.length) {
    throw new ApiError("PROMPT_NOT_PUBLISHED", `节点 ${node} 还没有发布提示词版本，请到管理后台 AI 控制台发布后再试`, 503);
  }
  const primary = versions.find((version) => version.is_primary) || versions[0];
  const candidate = versions.find((version) => version.id !== primary.id);
  if (candidate && candidate.rollout_percent > 0 && Math.random() * 100 < candidate.rollout_percent) {
    return candidate;
  }
  return primary;
}

export function listPromptVersions(db, node = null) {
  const rows = node
    ? db.prepare("SELECT * FROM prompt_versions WHERE node = ? ORDER BY version DESC").all(node)
    : db.prepare("SELECT * FROM prompt_versions ORDER BY node, version DESC").all();
  return rows.map((row) => ({
    id: row.id,
    node: row.node,
    version: row.version,
    content: row.content,
    status: row.status,
    isPrimary: Boolean(row.is_primary),
    rolloutPercent: row.rollout_percent,
    createdAt: row.created_at,
    publishedAt: row.published_at
  }));
}

export function createPromptVersion(db, actor, { node, content }) {
  if (!PROMPT_NODES.includes(node)) throw Errors.validation("提示词节点不合法");
  const text = String(content ?? "").trim();
  if (!text) throw Errors.validation("提示词内容不能为空");
  if (text.length > 20000) throw Errors.validation("提示词内容不能超过 20000 个字符");
  const maxVersion = db.prepare("SELECT MAX(version) AS v FROM prompt_versions WHERE node = ?").get(node).v || 0;
  const result = db.prepare(
    "INSERT INTO prompt_versions (node, version, content, status, is_primary, rollout_percent, created_by, created_at) VALUES (?, ?, ?, 'draft', 0, 100, ?, ?)"
  ).run(node, maxVersion + 1, text, actor?.id ?? null, Date.now());
  writeAudit(db, { actorType: "account", actorId: actor?.id ?? null, action: "create_prompt_version", target: `prompt:${node}:${maxVersion + 1}` });
  return { id: Number(result.lastInsertRowid), version: maxVersion + 1 };
}

export function publishPromptVersion(db, actor, id, rolloutPercent) {
  const row = db.prepare("SELECT * FROM prompt_versions WHERE id = ?").get(Number(id));
  if (!row) throw Errors.notFound("提示词版本不存在");
  const percent = Number(rolloutPercent);
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw Errors.validation("灰度比例应为 0 至 100 的整数");
  const now = Date.now();
  const primary = db.prepare("SELECT id FROM prompt_versions WHERE node = ? AND status = 'published' AND is_primary = 1").get(row.node);
  if (percent >= 100 || !primary) {
    db.prepare("UPDATE prompt_versions SET status = 'archived' WHERE node = ? AND status = 'published' AND id != ?").run(row.node, row.id);
    db.prepare("UPDATE prompt_versions SET status = 'published', is_primary = 1, rollout_percent = 100, published_at = ? WHERE id = ?").run(now, row.id);
  } else {
    db.prepare("UPDATE prompt_versions SET status = 'archived' WHERE node = ? AND status = 'published' AND is_primary = 0 AND id != ?").run(row.node, row.id);
    db.prepare("UPDATE prompt_versions SET status = 'published', is_primary = 0, rollout_percent = ?, published_at = ? WHERE id = ?").run(percent, now, row.id);
  }
  writeAudit(db, { actorType: "account", actorId: actor?.id ?? null, action: "publish_prompt_version", target: `prompt:${row.node}:${row.version}`, detail: { rolloutPercent: percent } });
}
