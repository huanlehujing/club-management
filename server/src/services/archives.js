import fs from "node:fs";
import path from "node:path";
import { ApiError, Errors } from "../errors.js";
import { writeAudit } from "../audit.js";
import { canManageActivity, getActivityRow } from "./activities.js";
import { parseJsonArray } from "./permissions.js";

const MAX_PHOTOS = 30;
const MAX_UPLOAD_PER_TIME = 9;

export function canManageArchive(db, account, activityRow) {
  if (canManageActivity(db, account, activityRow)) return true;
  return parseJsonArray(activityRow.archive_manager_ids).includes(account.id);
}

export function assertArchiveEditable(account, activityRow) {
  if (!["finished", "archived"].includes(activityRow.status)) {
    throw new ApiError("ACTIVITY_NOT_FINISHED", "活动结束后才能上传回顾", 409);
  }
}

export function saveArchive(db, config, actor, activityId, { summary, newPhotos = [], keepPhotoIds = null }) {
  const activity = getActivityRow(db, activityId);
  if (!activity) throw Errors.notFound("活动不存在");
  if (!canManageArchive(db, actor, activity)) throw Errors.forbidden("没有上传回顾的权限");
  assertArchiveEditable(actor, activity);

  const existing = db.prepare("SELECT * FROM archives WHERE activity_id = ?").get(activityId);
  const existingPhotoIds = existing ? parseJsonArray(existing.photo_file_ids) : [];
  let photoIds;
  if (keepPhotoIds === null) {
    photoIds = existingPhotoIds.concat(newPhotos);
  } else {
    if (!Array.isArray(keepPhotoIds)) throw Errors.validation("保留照片列表格式不正确");
    photoIds = keepPhotoIds.map(Number).filter((id) => existingPhotoIds.includes(id)).concat(newPhotos);
  }
  if (photoIds.length > MAX_PHOTOS) throw Errors.validation(`每个活动最多保留 ${MAX_PHOTOS} 张照片`);

  const text = String(summary ?? "").trim();
  if (!text) throw Errors.validation("请填写活动总结");
  if (text.length > 5000) throw Errors.validation("总结不能超过 5000 个字符");

  const now = Date.now();
  if (existing) {
    db.prepare("UPDATE archives SET photo_file_ids = ?, summary = ?, uploader_id = ?, updated_at = ? WHERE id = ?").run(
      JSON.stringify(photoIds),
      text,
      actor.id,
      now,
      existing.id
    );
  } else {
    db.prepare("INSERT INTO archives (activity_id, photo_file_ids, summary, uploader_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)").run(
      activityId,
      JSON.stringify(photoIds),
      text,
      actor.id,
      now,
      now
    );
  }
  writeAudit(db, { actorType: "account", actorId: actor.id, action: "save_archive", target: `activity:${activityId}`, detail: { photos: photoIds.length } });
  return { photoIds, summary: text };
}

export function registerPhoto(db, config, actor, activityId, file) {
  const activity = getActivityRow(db, activityId);
  if (!activity) throw Errors.notFound("活动不存在");
  if (!canManageArchive(db, actor, activity)) throw Errors.forbidden("没有上传回顾的权限");
  assertArchiveEditable(actor, activity);
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.mimetype)) {
    throw Errors.validation("只支持 jpg、png、webp、gif 格式的照片");
  }
  const dir = path.join(config.uploadsDir, "archives", String(activityId));
  fs.mkdirSync(dir, { recursive: true });
  const ext = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" }[file.mimetype];
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`;
  fs.writeFileSync(path.join(dir, fileName), file.buffer);
  const relPath = path.join("archives", String(activityId), fileName);
  const result = db.prepare(
    "INSERT INTO files (rel_path, original_name, mime, size, purpose, activity_id, uploader_id, created_at) VALUES (?, ?, ?, ?, 'archive_photo', ?, ?, ?)"
  ).run(relPath, file.originalname || fileName, file.mimetype, file.size, activityId, actor.id, Date.now());
  return Number(result.lastInsertRowid);
}

export function listArchives(db, { keyword = "" } = {}) {
  const search = String(keyword ?? "").trim().slice(0, 100);
  const where = search ? "WHERE act.title LIKE ? OR ar.summary LIKE ? OR act.location LIKE ?" : "";
  const params = search ? [`%${search}%`, `%${search}%`, `%${search}%`] : [];
  const rows = db.prepare(
    `SELECT ar.id, ar.activity_id, ar.photo_file_ids, ar.summary, ar.created_at, ar.updated_at,
            act.title, act.start_time, act.location
     FROM archives ar JOIN activities act ON act.id = ar.activity_id
     ${where}
     ORDER BY act.start_time DESC`
  ).all(...params);
  return rows.map((row) => {
    const photos = parseJsonArray(row.photo_file_ids);
    return {
      activityId: row.activity_id,
      title: row.title,
      startTime: row.start_time,
      location: row.location,
      photoCount: photos.length,
      coverFileId: photos[0] ?? null,
      summaryPreview: row.summary.length > 120 ? `${row.summary.slice(0, 120)}…` : row.summary,
      updatedAt: row.updated_at
    };
  });
}

export function getArchiveDetail(db, activityId) {
  const activity = getActivityRow(db, activityId);
  if (!activity) throw Errors.notFound("活动不存在");
  const row = db.prepare("SELECT * FROM archives WHERE activity_id = ?").get(activityId);
  if (!row) throw Errors.notFound("这个活动还没有回顾");
  const photos = parseJsonArray(row.photo_file_ids);
  const files = photos.length
    ? db.prepare(`SELECT id, original_name FROM files WHERE id IN (${photos.map(() => "?").join(",")})`).all(...photos)
    : [];
  const fileMap = new Map(files.map((file) => [file.id, file]));
  return {
    activityId,
    title: activity.title,
    startTime: activity.start_time,
    location: activity.location,
    summary: row.summary,
    photos: photos.map((id) => ({ fileId: id, name: fileMap.get(id)?.original_name ?? "" })),
    updatedAt: row.updated_at
  };
}

export function validateUploadCount(files) {
  if (files.length > MAX_UPLOAD_PER_TIME) throw Errors.validation(`每次最多上传 ${MAX_UPLOAD_PER_TIME} 张照片`);
}
