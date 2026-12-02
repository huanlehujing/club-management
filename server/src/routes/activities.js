import { Router } from "express";
import {
  createActivity,
  updateActivity,
  deleteActivity,
  listActivities,
  getActivityDetail
} from "../services/activities.js";
import {
  signupActivity,
  submitLeave,
  reviewRegistration,
  reviewRegistrationBatch,
  listRegistrations,
  listMyRegistrations,
  exportAttendanceList
} from "../services/registrations.js";
import { saveSubscription } from "../services/subscriptions.js";
import { Errors } from "../errors.js";

export function activitiesRouter({ db, config }) {
  const router = Router();

  router.get("/activities", (req, res) => {
    const data = listActivities(db, {
      page: req.query.page,
      pageSize: req.query.pageSize,
      hostClubId: req.query.hostClubId || null,
      keyword: req.query.keyword || ""
    });
    res.json({ ok: true, data });
  });

  router.get("/activities/:id", (req, res) => {
    res.json({ ok: true, data: getActivityDetail(db, req.account, req.params.id) });
  });

  router.post("/activities", (req, res) => {
    const id = createActivity(db, req.account, req.body || {});
    res.json({ ok: true, data: { id } });
  });

  router.patch("/activities/:id", (req, res) => {
    updateActivity(db, req.account, req.params.id, req.body || {});
    res.json({ ok: true, data: {} });
  });

  router.delete("/activities/:id", async (req, res) => {
    await deleteActivity(db, config, req.account, req.params.id);
    res.json({ ok: true, data: {} });
  });

  router.post("/activities/:id/signup", (req, res) => {
    res.json({ ok: true, data: signupActivity(db, req.account, req.params.id) });
  });

  router.post("/activities/:id/leave", (req, res) => {
    const { reason } = req.body || {};
    res.json({ ok: true, data: submitLeave(db, req.account, req.params.id, reason) });
  });

  router.post("/activities/:id/subscribe", (req, res) => {
    const { subscribed } = req.body || {};
    if (typeof subscribed !== "boolean") throw Errors.validation("订阅结果必须是布尔值");
    saveSubscription(db, req.account, req.params.id, subscribed);
    res.json({ ok: true, data: {} });
  });

  router.get("/activities/:id/registrations", (req, res) => {
    const items = listRegistrations(db, req.account, req.params.id, {
      type: ["signup", "leave"].includes(req.query.type) ? req.query.type : null,
      status: ["pending", "approved", "waitlisted", "rejected"].includes(req.query.status) ? req.query.status : null
    });
    res.json({ ok: true, data: { items } });
  });

  router.post("/activities/:id/registrations/:registrationId/review", (req, res) => {
    const { decision } = req.body || {};
    const result = reviewRegistration(db, req.account, req.params.registrationId, decision);
    res.json({ ok: true, data: result });
  });

  router.post("/activities/:id/registrations/review-batch", (req, res) => {
    const { registrationIds, decision } = req.body || {};
    const results = reviewRegistrationBatch(db, req.account, req.params.id, registrationIds, decision);
    res.json({ ok: true, data: { results } });
  });

  router.get("/activities/:id/export", async (req, res) => {
    const result = await exportAttendanceList(db, config, req.account, req.params.id);
    res.json({ ok: true, data: result });
  });

  router.get("/my/registrations", (req, res) => {
    res.json({ ok: true, data: { items: listMyRegistrations(db, req.account.id) } });
  });

  return router;
}
