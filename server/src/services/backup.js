import fs from "node:fs";
import path from "node:path";
import { getSetting } from "../db.js";

export function runBackup(db, config, now = Date.now()) {
  const stamp = new Date(now);
  const pad = (value) => String(value).padStart(2, "0");
  const fileName = `club-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(stamp.getDate())}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}.db`;
  const fullPath = path.join(config.backupsDir, fileName);
  db.exec(`VACUUM INTO '${fullPath.replaceAll("'", "''")}'`);
  const size = fs.statSync(fullPath).size;
  db.prepare("INSERT INTO backups (rel_path, size, created_at) VALUES (?, ?, ?)").run(fileName, size, now);
  rotateBackups(db, config, 7);
  db.prepare("DELETE FROM request_stats WHERE created_at < ?").run(now - 7 * 24 * 60 * 60 * 1000);
  return { fileName, size };
}

export function rotateBackups(db, config, keep) {
  const rows = db.prepare("SELECT * FROM backups ORDER BY created_at DESC").all();
  for (const row of rows.slice(keep)) {
    const fullPath = path.join(config.backupsDir, row.rel_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    db.prepare("DELETE FROM backups WHERE id = ?").run(row.id);
  }
}

export function listBackups(db) {
  return db.prepare("SELECT id, rel_path, size, created_at FROM backups ORDER BY created_at DESC").all().map((row) => ({
    id: row.id,
    fileName: row.rel_path,
    size: row.size,
    createdAt: row.created_at
  }));
}

export function lastBackupAt(db) {
  const row = db.prepare("SELECT created_at FROM backups ORDER BY created_at DESC LIMIT 1").get();
  return row ? row.created_at : null;
}

export function schedulerHeartbeat(db) {
  return getSetting(db, "scheduler_heartbeat", null);
}
