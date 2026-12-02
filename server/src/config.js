import path from "node:path";
import { fileURLToPath } from "node:url";

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadConfig(overrides = {}) {
  const config = {
    port: overrides.port ?? Number(process.env.PORT || 8787),
    serverRoot,
    dataDir: overrides.dataDir ?? path.resolve(serverRoot, process.env.DATA_DIR || "data"),
    uploadsDir: overrides.uploadsDir ?? path.resolve(serverRoot, process.env.UPLOADS_DIR || "uploads"),
    backupsDir: overrides.backupsDir ?? path.resolve(serverRoot, process.env.BACKUPS_DIR || "backups"),
    publicDir: path.join(serverRoot, "public"),
    masterKey: overrides.masterKey ?? process.env.MASTER_KEY ?? "",
    checkinKey: overrides.checkinKey ?? process.env.CHECKIN_SIGNING_KEY ?? "",
    wxAppId: process.env.WX_APPID || "",
    wxSecret: process.env.WX_SECRET || "",
    subscribeTemplateId: process.env.SUBSCRIBE_TEMPLATE_ID || "",
    webOrigins: (process.env.WEB_ORIGIN || "http://localhost:5173")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    sessionTtlMs: 30 * 24 * 60 * 60 * 1000,
    checkinTokenIntervalMs: 60 * 1000,
    checkinCodeTtlMs: 90 * 1000,
    ai: {
      failureThreshold: 3,
      cooldownMs: 10 * 60 * 1000,
      requestTimeoutMs: Number(process.env.AI_REQUEST_TIMEOUT_MS || 60000),
      maxToolRounds: 6,
    },
    schedulerEnabled: overrides.schedulerEnabled ?? true,
    skipSecretCheck: overrides.skipSecretCheck ?? false
  };
  config.dbFile = path.join(config.dataDir, "club.db");

  if (!config.skipSecretCheck) {
    if (!config.masterKey || config.masterKey.length < 32) {
      throw new Error("MASTER_KEY 未配置或长度不足 32 个字符，请检查 server/.env");
    }
    if (!config.checkinKey || config.checkinKey.length < 32) {
      throw new Error("CHECKIN_SIGNING_KEY 未配置或长度不足 32 个字符，请检查 server/.env");
    }
  }
  return config;
}
