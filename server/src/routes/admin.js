import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import ExcelJS from "exceljs";
import { Errors } from "../errors.js";
import { writeAudit } from "../audit.js";
import { buildDashboard } from "../services/dashboard.js";
import { runBackup, listBackups } from "../services/backup.js";
import { importStudents, DEFAULT_PASSWORD } from "../services/accounts.js";
import { createClub, updateClub, setMemberRole } from "../services/clubs.js";
import { randomToken, sha256, hashPassword } from "../security.js";

const uploadXlsx = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

function requireAccountActor(req) {
  if (req.apiToken && !req.account) throw Errors.forbidden("接口令牌不能执行此操作");
  return req.account;
}

export function adminRouter({ db, config }) {
  const router = Router();

  router.get("/dashboard", (req, res) => {
    res.json({ ok: true, data: buildDashboard(db, config) });
  });

  router.post("/students/import", uploadXlsx.single("file"), async (req, res) => {
    requireAccountActor(req);
    if (!req.file) throw Errors.validation("请上传 Excel 文件");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(req.file.buffer);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw Errors.validation("表格里没有工作表");
    const headers = {};
    sheet.getRow(1).eachCell((cell, col) => {
      const key = String(cell.value ?? "").trim();
      if (key) headers[key] = col;
    });
    const pick = (...names) => names.map((name) => headers[name]).find(Boolean) ?? null;
    const studentIdCol = pick("学号", "studentId", "student_id");
    const nameCol = pick("姓名", "name");
    const classCol = pick("班级", "className", "class_name");
    if (!studentIdCol || !nameCol || !classCol) {
      throw Errors.validation("表头需要包含三列：学号、姓名、班级");
    }
    const rows = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const studentId = row.getCell(studentIdCol).text.trim();
      const name = row.getCell(nameCol).text.trim();
      const className = row.getCell(classCol).text.trim();
      if (!studentId && !name && !className) return;
      rows.push({ line: rowNumber, studentId, name, className });
    });
    if (!rows.length) throw Errors.validation("表格里没有数据行");
    const result = importStudents(db, rows);
    writeAudit(db, {
      actorType: "account",
      actorId: req.account.id,
      action: "import_students",
      detail: { created: result.created.length, skipped: result.skipped.length, conflicts: result.conflicts.length }
    });
    res.json({ ok: true, data: result });
  });

  router.get("/accounts", (req, res) => {
    const query = String(req.query.query ?? "").trim();
    const rows = query
      ? db.prepare("SELECT id, name, student_id, class_name FROM accounts WHERE name LIKE ? OR student_id LIKE ? ORDER BY student_id LIMIT 50").all(`%${query}%`, `%${query}%`)
      : db.prepare("SELECT id, name, student_id, class_name FROM accounts ORDER BY student_id LIMIT 50").all();
    res.json({
      ok: true,
      data: { items: rows.map((row) => ({ id: row.id, name: row.name, studentId: row.student_id, className: row.class_name })) }
    });
  });

  router.post("/accounts/:id/reset-password", (req, res) => {
    const account = db.prepare("SELECT id, name FROM accounts WHERE id = ?").get(Number(req.params.id));
    if (!account) throw Errors.notFound("账号不存在");
    const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
    db.prepare("UPDATE accounts SET password_salt = ?, password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?").run(
      salt,
      hash,
      Date.now(),
      account.id
    );
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "reset_password", target: `account:${account.id}` });
    res.json({ ok: true, data: { accountId: account.id } });
  });

  router.post("/clubs", (req, res) => {
    const actor = req.apiToken && !req.account ? { id: null, role: "super_admin" } : req.account;
    const id = createClub(db, actor, req.body || {});
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "create_club", target: `club:${id}` });
    res.json({ ok: true, data: { id } });
  });

  router.patch("/clubs/:id", (req, res) => {
    const actor = req.apiToken && !req.account ? { id: null, role: "super_admin" } : req.account;
    updateClub(db, actor, req.params.id, req.body || {});
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "update_club", target: `club:${req.params.id}` });
    res.json({ ok: true, data: {} });
  });

  router.post("/clubs/:id/members/:accountId/role", (req, res) => {
    const actor = req.apiToken && !req.account ? { id: null, role: "super_admin" } : req.account;
    const { role } = req.body || {};
    setMemberRole(db, actor, req.params.id, Number(req.params.accountId), role);
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "set_member_role", target: `club:${req.params.id}:account:${req.params.accountId}`, detail: { role } });
    res.json({ ok: true, data: {} });
  });

  router.get("/alerts", (req, res) => {
    const status = ["open", "seen", "resolved"].includes(req.query.status) ? req.query.status : null;
    const page = Math.max(Number(req.query.page) || 1, 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize) || 20, 1), 100);
    const clause = status ? "WHERE status = ?" : "";
    const params = status ? [status] : [];
    const total = db.prepare(`SELECT COUNT(*) AS c FROM alerts ${clause}`).get(...params).c;
    const rows = db.prepare(`SELECT * FROM alerts ${clause} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, pageSize, (page - 1) * pageSize);
    res.json({
      ok: true,
      data: {
        total,
        page,
        pageSize,
        items: rows.map((row) => ({
          id: row.id,
          level: row.level,
          source: row.source,
          title: row.title,
          body: row.body,
          status: row.status,
          relatedRunId: row.related_run_id,
          createdAt: row.created_at
        }))
      }
    });
  });

  router.post("/alerts/:id/status", (req, res) => {
    const { status } = req.body || {};
    if (!["open", "seen", "resolved"].includes(status)) throw Errors.validation("告警状态不合法");
    const alert = db.prepare("SELECT id FROM alerts WHERE id = ?").get(Number(req.params.id));
    if (!alert) throw Errors.notFound("告警不存在");
    db.prepare("UPDATE alerts SET status = ?, updated_at = ? WHERE id = ?").run(status, Date.now(), alert.id);
    res.json({ ok: true, data: {} });
  });

  router.get("/backups", (req, res) => {
    res.json({ ok: true, data: { items: listBackups(db) } });
  });

  router.post("/backups", (req, res) => {
    const result = runBackup(db, config);
    writeAudit(db, { actorType: "account", actorId: req.account?.id ?? null, action: "manual_backup" });
    res.json({ ok: true, data: result });
  });

  router.get("/backups/:id/download", (req, res) => {
    if (req.apiToken && !req.account) throw Errors.forbidden("接口令牌不能下载数据库备份");
    const row = db.prepare("SELECT * FROM backups WHERE id = ?").get(Number(req.params.id));
    if (!row) throw Errors.notFound("备份不存在");
    const fullPath = path.join(config.backupsDir, row.rel_path);
    if (!fs.existsSync(fullPath)) throw Errors.notFound("备份文件已丢失");
    res.download(fullPath, row.rel_path);
  });

  router.get("/api-tokens", (req, res) => {
    const rows = db.prepare("SELECT id, name, scope, token_hint, created_at, last_used_at, revoked, created_by FROM api_tokens ORDER BY created_at DESC").all();
    res.json({
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          name: row.name,
          scope: row.scope,
          tokenHint: row.token_hint,
          createdAt: row.created_at,
          lastUsedAt: row.last_used_at,
          revoked: Boolean(row.revoked)
        }))
      }
    });
  });

  router.post("/api-tokens", (req, res) => {
    const account = requireAccountActor(req);
    const { name, scope } = req.body || {};
    const trimmed = String(name ?? "").trim();
    if (!trimmed || trimmed.length > 40) throw Errors.validation("令牌名称长度应为 1 至 40 个字符");
    if (!["read", "write"].includes(scope)) throw Errors.validation("令牌权限只能是 read 或 write");
    const token = `sk_club_${randomToken(32)}`;
    const result = db.prepare("INSERT INTO api_tokens (name, scope, token_hash, token_hint, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
      trimmed,
      scope,
      sha256(token),
      `${token.slice(0, 16)}……`,
      account.id,
      Date.now()
    );
    writeAudit(db, { actorType: "account", actorId: account.id, action: "create_api_token", target: `api_token:${result.lastInsertRowid}`, detail: { scope } });
    res.json({ ok: true, data: { id: Number(result.lastInsertRowid), token, note: "令牌只显示这一次，请立即保存" } });
  });

  router.delete("/api-tokens/:id", (req, res) => {
    const account = requireAccountActor(req);
    const row = db.prepare("SELECT * FROM api_tokens WHERE id = ?").get(Number(req.params.id));
    if (!row) throw Errors.notFound("令牌不存在");
    db.prepare("UPDATE api_tokens SET revoked = 1 WHERE id = ?").run(row.id);
    writeAudit(db, { actorType: "account", actorId: account.id, action: "revoke_api_token", target: `api_token:${row.id}` });
    res.json({ ok: true, data: {} });
  });

  router.get("/audit-logs", (req, res) => {
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
    const rows = db.prepare("SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?").all(limit);
    res.json({
      ok: true,
      data: {
        items: rows.map((row) => ({
          id: row.id,
          actorType: row.actor_type,
          actorId: row.actor_id,
          action: row.action,
          target: row.target,
          detail: row.detail ? JSON.parse(row.detail) : null,
          createdAt: row.created_at
        }))
      }
    });
  });

  router.get("/metrics", (req, res) => {
    const dashboard = buildDashboard(db, config);
    res.json({
      ok: true,
      data: {
        web: dashboard.web,
        ai: dashboard.ai,
        business: dashboard.business,
        backups: dashboard.backups,
        alerts: { openCount: dashboard.alerts.openCount, byLevel: dashboard.alerts.byLevel },
        schedulerHeartbeat: dashboard.web.schedulerHeartbeat
      }
    });
  });

  return router;
}
