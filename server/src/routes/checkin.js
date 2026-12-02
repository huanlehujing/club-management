import { Router } from "express";
import { issueCheckinCode, getCheckinStatus, verifyCheckin } from "../services/checkin.js";
import { Errors } from "../errors.js";

export function checkinRouter({ db, config }) {
  const router = Router();

  router.get("/activities/:id/checkin-code", async (req, res) => {
    const data = await issueCheckinCode(db, config, req.account, req.params.id);
    res.json({ ok: true, data });
  });

  router.get("/activities/:id/checkin/status", (req, res) => {
    res.json({ ok: true, data: getCheckinStatus(db, req.account, req.params.id) });
  });

  router.post("/activities/:id/checkin/verify", (req, res) => {
    const { code } = req.body || {};
    if (typeof code !== "string" || !code) throw Errors.validation("缺少签到码内容");
    const data = verifyCheckin(db, config, req.account, code, req.params.id);
    res.json({ ok: true, data });
  });

  return router;
}
