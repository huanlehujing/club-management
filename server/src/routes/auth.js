import { Router } from "express";
import { ApiError, Errors } from "../errors.js";
import { hashPassword, randomToken, verifyPassword } from "../security.js";
import { clearSessionCookie, setSessionCookie } from "../http.js";
import { code2session, isWechatConfigured } from "../services/wechat.js";
import { serializeAccount } from "../services/accounts.js";
import { writeAudit } from "../audit.js";
import { requireLogin } from "../middleware/auth.js";

export function authRouter({ db, config }) {
  const router = Router();

  router.post("/login", async (req, res) => {
    const { studentId, password, wxCode } = req.body || {};
    if (typeof studentId !== "string" || typeof password !== "string" || !studentId.trim() || !password) {
      throw Errors.validation("请填写学号和密码");
    }
    const account = db.prepare("SELECT * FROM accounts WHERE student_id = ?").get(studentId.trim());
    if (!account || !verifyPassword(password, account.password_salt, account.password_hash)) {
      throw new ApiError("LOGIN_FAILED", "账号或密码错误", 401);
    }
    if (wxCode) {
      if (!isWechatConfigured(config)) throw Errors.wechatNotConfigured();
      const openid = await code2session(config, wxCode);
      if (account.openid && account.openid !== openid) {
        throw new ApiError("WECHAT_BOUND_ELSEWHERE", "该学号已绑定其他微信，不能再次绑定", 409);
      }
      if (!account.openid) {
        const owner = db.prepare("SELECT id FROM accounts WHERE openid = ?").get(openid);
        if (owner && owner.id !== account.id) {
          throw new ApiError("WECHAT_ALREADY_BOUND", "该微信已绑定其他学号", 409);
        }
        db.prepare("UPDATE accounts SET openid = ?, updated_at = ? WHERE id = ?").run(openid, Date.now(), account.id);
      }
    }
    const token = randomToken();
    const now = Date.now();
    db.prepare("INSERT INTO sessions (token, account_id, channel, created_at, expires_at, last_seen_at) VALUES (?, ?, 'web', ?, ?, ?)").run(
      token,
      account.id,
      now,
      now + config.sessionTtlMs,
      now
    );
    db.prepare("UPDATE accounts SET last_login_at = ?, updated_at = ? WHERE id = ?").run(now, now, account.id);
    setSessionCookie(res, token, config.sessionTtlMs);
    res.json({
      ok: true,
      data: {
        token,
        account: serializeAccount(account),
        mustChangePassword: Boolean(account.must_change_password)
      }
    });
  });

  router.post("/logout", requireLogin(), (req, res) => {
    if (req.sessionToken) {
      db.prepare("DELETE FROM sessions WHERE token = ?").run(req.sessionToken);
    }
    clearSessionCookie(res);
    res.json({ ok: true, data: {} });
  });

  router.get("/me", requireLogin(), (req, res) => {
    if (req.apiToken && !req.account) {
      return res.json({ ok: true, data: { account: null, clubs: [], apiToken: { name: req.apiToken.name, scope: req.apiToken.scope } } });
    }
    const clubs = db.prepare(
      "SELECT m.club_id AS clubId, m.role, c.name, c.status FROM memberships m JOIN clubs c ON c.id = m.club_id WHERE m.account_id = ? ORDER BY c.name"
    ).all(req.account.id);
    res.json({ ok: true, data: { account: serializeAccount(req.account), clubs } });
  });

  router.post("/change-password", requireLogin(), (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
      throw Errors.validation("请填写当前密码和新密码");
    }
    if (newPassword.length < 8 || newPassword.length > 64) {
      throw Errors.validation("新密码长度应为 8 至 64 个字符");
    }
    if (newPassword === "123456") {
      throw Errors.validation("新密码不能使用初始密码");
    }
    const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.account.id);
    if (!verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
      throw new ApiError("WRONG_PASSWORD", "当前密码不正确", 400);
    }
    const { salt, hash } = hashPassword(newPassword);
    db.prepare("UPDATE accounts SET password_salt = ?, password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?").run(
      salt,
      hash,
      Date.now(),
      row.id
    );
    writeAudit(db, { actorType: "account", actorId: row.id, action: "change_password" });
    res.json({ ok: true, data: {} });
  });

  router.post("/bind-wechat", requireLogin(), async (req, res) => {
    const { code } = req.body || {};
    if (typeof code !== "string" || !code) throw Errors.validation("缺少微信登录凭证");
    if (!isWechatConfigured(config)) throw Errors.wechatNotConfigured();
    const openid = await code2session(config, code);
    const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.account.id);
    if (row.openid && row.openid !== openid) {
      throw new ApiError("WECHAT_BOUND_ELSEWHERE", "该学号已绑定其他微信，不能再次绑定", 409);
    }
    if (!row.openid) {
      const owner = db.prepare("SELECT id FROM accounts WHERE openid = ?").get(openid);
      if (owner && owner.id !== row.id) {
        throw new ApiError("WECHAT_ALREADY_BOUND", "该微信已绑定其他学号", 409);
      }
      db.prepare("UPDATE accounts SET openid = ?, updated_at = ? WHERE id = ?").run(openid, Date.now(), row.id);
    }
    writeAudit(db, { actorType: "account", actorId: row.id, action: "bind_wechat" });
    res.json({ ok: true, data: {} });
  });

  return router;
}
