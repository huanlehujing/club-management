import { Errors } from "../errors.js";
import { sha256 } from "../security.js";
import { parseCookies } from "../http.js";

export function authenticate(db) {
  return (req, res, next) => {
    req.account = null;
    req.sessionToken = null;
    req.apiToken = null;
    let token = parseCookies(req.headers.cookie).session || null;
    const header = req.headers.authorization;
    if (header && header.startsWith("Bearer ")) token = header.slice(7).trim();
    if (!token) return next();
    if (token.startsWith("sk_club_")) {
      const row = db.prepare("SELECT * FROM api_tokens WHERE token_hash = ? AND revoked = 0").get(sha256(token));
      if (row) {
        req.apiToken = row;
        db.prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").run(Date.now(), row.id);
      }
      return next();
    }
    const row = db.prepare(
      `SELECT s.token AS session_token, s.expires_at,
              a.id, a.student_id, a.name, a.class_name, a.role, a.must_change_password, a.openid
       FROM sessions s JOIN accounts a ON a.id = s.account_id
       WHERE s.token = ?`
    ).get(token);
    if (row && row.expires_at > Date.now()) {
      req.account = {
        id: row.id,
        studentId: row.student_id,
        name: row.name,
        className: row.class_name,
        role: row.role,
        mustChangePassword: Boolean(row.must_change_password),
        openid: row.openid
      };
      req.sessionToken = token;
      db.prepare("UPDATE sessions SET last_seen_at = ? WHERE token = ?").run(Date.now(), token);
    }
    next();
  };
}

export function requireLogin() {
  return (req, res, next) => {
    if (!req.account && !req.apiToken) throw Errors.unauthorized();
    next();
  };
}

export function requireReady() {
  return (req, res, next) => {
    if (req.apiToken && !req.account) throw Errors.forbidden("接口令牌不能访问此接口");
    if (!req.account) throw Errors.unauthorized();
    if (req.account.mustChangePassword) throw Errors.mustChangePassword();
    next();
  };
}

export function requireAdmin() {
  return (req, res, next) => {
    if (req.apiToken) {
      const isRead = req.method === "GET" || req.method === "HEAD";
      if (req.apiToken.scope !== "write" && !isRead) {
        throw Errors.forbidden("该接口令牌没有写入权限");
      }
      return next();
    }
    if (!req.account) throw Errors.unauthorized();
    if (req.account.mustChangePassword) throw Errors.mustChangePassword();
    if (req.account.role !== "super_admin") throw Errors.forbidden("仅超级管理员可用");
    next();
  };
}

export function actorOf(req) {
  if (req.apiToken) return { type: "api_token", id: req.apiToken.id };
  if (req.account) return { type: "account", id: req.account.id };
  return { type: "system", id: null };
}

export function originGuard(config) {
  return (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === "GET" || method === "HEAD" || method === "OPTIONS") return next();
    const header = req.headers.authorization;
    if (header && header.startsWith("Bearer ")) return next();
    const origin = req.headers.origin;
    if (origin) {
      let sameHost = false;
      try {
        sameHost = new URL(origin).host === req.headers.host;
      } catch {
        sameHost = false;
      }
      if (!sameHost && !config.webOrigins.includes(origin)) {
        return next(Errors.forbidden("请求来源不受信任"));
      }
    }
    next();
  };
}

export function cors(config) {
  return (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && config.webOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.setHeader("Vary", "Origin");
    }
    if (req.method === "OPTIONS") return res.status(204).end();
    next();
  };
}
