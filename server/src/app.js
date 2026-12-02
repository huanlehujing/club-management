import fs from "node:fs";
import path from "node:path";
import express from "express";
import { ApiError } from "./errors.js";
import { metricsMiddleware } from "./metrics.js";
import { authenticate, cors, originGuard, requireAdmin, requireReady } from "./middleware/auth.js";
import { schedulerHeartbeat } from "./services/backup.js";
import { authRouter } from "./routes/auth.js";
import { profileRouter } from "./routes/profile.js";
import { clubsRouter } from "./routes/clubs.js";
import { activitiesRouter } from "./routes/activities.js";
import { checkinRouter } from "./routes/checkin.js";
import { archivesRouter } from "./routes/archives.js";
import { filesRouter } from "./routes/files.js";
import { miniappRouter } from "./routes/miniapp.js";
import { adminRouter } from "./routes/admin.js";
import { aiAdminRouter } from "./routes/aiAdmin.js";

export const SERVER_VERSION = "0.1.0";

export function createApp({ db, config }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(metricsMiddleware(db));
  app.use(authenticate(db));
  app.use(cors(config));
  app.use(originGuard(config));

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true,
      data: { status: "up", version: SERVER_VERSION, time: Date.now(), schedulerHeartbeat: schedulerHeartbeat(db) }
    });
  });

  app.use("/api/auth", authRouter({ db, config }));
  app.use("/api/admin", requireAdmin(), aiAdminRouter({ db, config }));
  app.use("/api/admin", requireAdmin(), adminRouter({ db, config }));
  app.use("/api", requireReady(), profileRouter({ db }));
  app.use("/api", requireReady(), clubsRouter({ db }));
  app.use("/api", requireReady(), activitiesRouter({ db, config }));
  app.use("/api", requireReady(), checkinRouter({ db, config }));
  app.use("/api", requireReady(), archivesRouter({ db, config }));
  app.use("/api", requireReady(), filesRouter({ db, config }));
  app.use("/api", requireReady(), miniappRouter({ config }));

  const indexHtml = path.join(config.publicDir, "index.html");
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.publicDir));
    app.use((req, res, next) => {
      if (req.method === "GET" && !req.path.startsWith("/api/")) {
        return res.sendFile(indexHtml);
      }
      next();
    });
  }

  app.use("/api", (req, res) => {
    res.status(404).json({ ok: false, code: "NOT_FOUND", message: "接口不存在" });
  });

  app.use((err, req, res, next) => {
    if (err instanceof ApiError) {
      return res.status(err.status).json({ ok: false, code: err.code, message: err.message });
    }
    if (err && err.type === "entity.parse.failed") {
      return res.status(400).json({ ok: false, code: "INVALID_JSON", message: "请求内容不是合法 JSON" });
    }
    if (err && err.name === "MulterError") {
      return res.status(400).json({ ok: false, code: "UPLOAD_FAILED", message: `文件上传失败：${err.message}` });
    }
    console.error("[服务器错误]", err);
    return res.status(500).json({ ok: false, code: "INTERNAL", message: "服务器内部错误" });
  });

  return app;
}
