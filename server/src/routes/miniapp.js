import { Router } from "express";

export function miniappRouter({ config }) {
  const router = Router();

  router.get("/miniapp/config", (req, res) => {
    res.json({
      ok: true,
      data: {
        wechatConfigured: Boolean(config.wxAppId && config.wxSecret),
        subscribeTemplateId: config.subscribeTemplateId || "",
        checkinCodeTtlMs: config.checkinCodeTtlMs
      }
    });
  });

  return router;
}
