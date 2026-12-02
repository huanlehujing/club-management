import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import { Errors } from "../errors.js";
import { assertCanManageActivity } from "../services/activities.js";

export function filesRouter({ db, config }) {
  const router = Router();

  router.get("/files/:id", (req, res) => {
    const file = db.prepare("SELECT * FROM files WHERE id = ?").get(Number(req.params.id));
    if (!file) throw Errors.notFound("文件不存在");
    if (file.purpose === "export") {
      const activity = db.prepare("SELECT * FROM activities WHERE id = ?").get(file.activity_id);
      if (!activity) throw Errors.notFound("活动不存在");
      assertCanManageActivity(db, req.account, activity);
    }
    const fullPath = path.join(config.uploadsDir, file.rel_path);
    if (!fs.existsSync(fullPath)) throw Errors.notFound("文件已丢失");
    res.setHeader("Content-Type", file.mime);
    res.setHeader("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(file.original_name)}`);
    res.sendFile(fullPath);
  });

  return router;
}
