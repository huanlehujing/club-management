import { Router } from "express";
import {
  listClubs,
  getClub,
  joinClub,
  listClubRequests,
  reviewClubRequest,
  listClubMembers,
  listMyMemberships,
  listMyJoinRequests,
  serializeClub
} from "../services/clubs.js";
import { listActivities } from "../services/activities.js";
import { writeAudit } from "../audit.js";
import { Errors } from "../errors.js";

export function clubsRouter({ db }) {
  const router = Router();

  router.get("/clubs", (req, res) => {
    res.json({ ok: true, data: { items: listClubs(db, { keyword: req.query.keyword || "" }) } });
  });

  router.get("/clubs/:id", (req, res) => {
    const club = getClub(db, req.params.id);
    if (!club) throw Errors.notFound("社团不存在");
    const activities = listActivities(db, { hostClubId: club.id, page: 1, pageSize: 20 });
    const membership = db.prepare("SELECT role FROM memberships WHERE club_id = ? AND account_id = ?").get(club.id, req.account.id);
    res.json({
      ok: true,
      data: {
        club: serializeClub(club),
        myRole: membership ? membership.role : null,
        activities: activities.items
      }
    });
  });

  router.post("/clubs/:id/join", (req, res) => {
    const requestId = joinClub(db, req.params.id, req.account.id);
    res.json({ ok: true, data: { requestId } });
  });

  router.get("/clubs/:id/requests", (req, res) => {
    const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
    res.json({ ok: true, data: { items: listClubRequests(db, req.account, req.params.id, status) } });
  });

  router.post("/clubs/:id/requests/:requestId/review", (req, res) => {
    const { decision } = req.body || {};
    const request = db.prepare("SELECT * FROM membership_requests WHERE id = ? AND club_id = ?").get(req.params.requestId, req.params.id);
    if (!request) throw Errors.notFound("申请不存在");
    reviewClubRequest(db, req.account, request.id, decision);
    writeAudit(db, { actorType: "account", actorId: req.account.id, action: "review_membership_request", target: `request:${request.id}`, detail: { decision } });
    res.json({ ok: true, data: { status: decision === "approve" ? "approved" : "rejected" } });
  });

  router.get("/clubs/:id/members", (req, res) => {
    res.json({ ok: true, data: { items: listClubMembers(db, req.account, req.params.id) } });
  });

  router.get("/my/memberships", (req, res) => {
    res.json({ ok: true, data: { items: listMyMemberships(db, req.account.id) } });
  });

  router.get("/my/join-requests", (req, res) => {
    res.json({ ok: true, data: { items: listMyJoinRequests(db, req.account.id) } });
  });

  return router;
}
