import { Router } from "express";
import multer from "multer";
import { Errors } from "../errors.js";
import { listArchives, getArchiveDetail, saveArchive, registerPhoto, validateUploadCount } from "../services/archives.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 9 }
});

export function archivesRouter({ db, config }) {
  const router = Router();

  router.get("/archives", (req, res) => {
    res.json({ ok: true, data: { items: listArchives(db, { keyword: req.query.keyword || "" }) } });
  });

  router.get("/archives/:activityId", (req, res) => {
    res.json({ ok: true, data: getArchiveDetail(db, req.params.activityId) });
  });

  function saveArchiveHandler(req, res) {
    const body = req.body || {};
    const summary = String(body.summary ?? "").trim();
    if (!summary) throw Errors.validation("请填写活动总结");
    if (summary.length > 5000) throw Errors.validation("总结不能超过 5000 个字符");
    let keepPhotoIds = null;
    if (body.keepPhotoIds !== undefined) {
      if (Array.isArray(body.keepPhotoIds)) {
        keepPhotoIds = body.keepPhotoIds;
      } else {
        try {
          keepPhotoIds = JSON.parse(body.keepPhotoIds);
        } catch {
          throw Errors.validation("keepPhotoIds 不是合法 JSON");
        }
      }
    }
    const files = Array.isArray(req.files) ? req.files : [];
    validateUploadCount(files);
    const newPhotoIds = files.map((file) => registerPhoto(db, config, req.account, req.params.activityId, file));
    const result = saveArchive(db, config, req.account, req.params.activityId, { summary, newPhotos: newPhotoIds, keepPhotoIds });
    res.json({ ok: true, data: result });
  }

  router.put("/archives/:activityId", upload.array("photos", 9), saveArchiveHandler);
  // 小程序 wx.uploadFile 在部分基础库版本上不支持 PUT，保留 POST 等价入口
  router.post("/archives/:activityId", upload.array("photos", 9), saveArchiveHandler);

  return router;
}
