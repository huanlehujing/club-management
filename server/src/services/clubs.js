import { Errors } from "../errors.js";
import { assertClubAdmin, assertSuperAdmin } from "./permissions.js";

export function serializeClub(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function listClubs(db, { keyword = "" } = {}) {
  const search = String(keyword ?? "").trim().slice(0, 100);
  if (!search) return db.prepare("SELECT * FROM clubs ORDER BY status = 'active' DESC, name").all().map(serializeClub);
  const pattern = `%${search}%`;
  return db.prepare("SELECT * FROM clubs WHERE name LIKE ? OR description LIKE ? ORDER BY status = 'active' DESC, name").all(pattern, pattern).map(serializeClub);
}

export function getClub(db, id) {
  return db.prepare("SELECT * FROM clubs WHERE id = ?").get(id) || null;
}

export function createClub(db, actor, { name, description = "", status = "active" }) {
  assertSuperAdmin(actor);
  const trimmed = String(name ?? "").trim();
  if (!trimmed || trimmed.length > 40) throw Errors.validation("社团名称长度应为 1 至 40 个字符");
  if (String(description).length > 500) throw Errors.validation("社团简介不能超过 500 个字符");
  if (!["active", "inactive"].includes(status)) throw Errors.validation("社团状态不合法");
  const now = Date.now();
  const result = db.prepare("INSERT INTO clubs (name, description, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").run(
    trimmed,
    String(description).trim(),
    status,
    now,
    now
  );
  return Number(result.lastInsertRowid);
}

export function updateClub(db, actor, id, patch) {
  assertSuperAdmin(actor);
  const row = getClub(db, id);
  if (!row) throw Errors.notFound("社团不存在");
  const next = {
    name: patch.name !== undefined ? String(patch.name).trim() : row.name,
    description: patch.description !== undefined ? String(patch.description).trim() : row.description,
    status: patch.status !== undefined ? patch.status : row.status
  };
  if (!next.name || next.name.length > 40) throw Errors.validation("社团名称长度应为 1 至 40 个字符");
  if (next.description.length > 500) throw Errors.validation("社团简介不能超过 500 个字符");
  if (!["active", "inactive"].includes(next.status)) throw Errors.validation("社团状态不合法");
  db.prepare("UPDATE clubs SET name = ?, description = ?, status = ?, updated_at = ? WHERE id = ?").run(
    next.name,
    next.description,
    next.status,
    Date.now(),
    id
  );
}

export function joinClub(db, clubId, accountId) {
  const club = getClub(db, clubId);
  if (!club) throw Errors.notFound("社团不存在");
  if (club.status !== "active") throw Errors.validation("该社团暂未开放加入");
  const membership = db.prepare("SELECT id FROM memberships WHERE club_id = ? AND account_id = ?").get(clubId, accountId);
  if (membership) throw Errors.conflict("ALREADY_MEMBER", "你已经是该社团成员");
  const existing = db.prepare("SELECT * FROM membership_requests WHERE club_id = ? AND account_id = ?").get(clubId, accountId);
  const now = Date.now();
  if (existing) {
    if (existing.status === "pending") throw Errors.conflict("REQUEST_PENDING", "申请正在处理中，请等待审核");
    if (existing.status === "rejected") {
      db.prepare("UPDATE membership_requests SET status = 'pending', submit_time = ?, reviewer_id = NULL, review_time = NULL WHERE id = ?").run(now, existing.id);
      return Number(existing.id);
    }
    throw Errors.conflict("REQUEST_EXISTS", "已提交过申请");
  }
  const result = db.prepare("INSERT INTO membership_requests (club_id, account_id, status, submit_time) VALUES (?, ?, 'pending', ?)").run(clubId, accountId, now);
  return Number(result.lastInsertRowid);
}

export function listClubRequests(db, actor, clubId, status = "pending") {
  assertClubAdmin(db, clubId, actor);
  return db.prepare(
    `SELECT r.id, r.status, r.submit_time, a.name, a.student_id, a.class_name
     FROM membership_requests r JOIN accounts a ON a.id = r.account_id
     WHERE r.club_id = ? AND r.status = ?
     ORDER BY r.submit_time`
  ).all(clubId, status).map((row) => ({
    id: row.id,
    status: row.status,
    submitTime: row.submit_time,
    name: row.name,
    studentId: row.student_id,
    className: row.class_name
  }));
}

export function reviewClubRequest(db, actor, requestId, decision) {
  if (!["approve", "reject"].includes(decision)) throw Errors.validation("审核结果不合法");
  const request = db.prepare("SELECT * FROM membership_requests WHERE id = ?").get(requestId);
  if (!request) throw Errors.notFound("申请不存在");
  assertClubAdmin(db, request.club_id, actor);
  if (request.status !== "pending") throw Errors.conflict("ALREADY_REVIEWED", "该申请已处理过");
  const now = Date.now();
  if (decision === "approve") {
    db.prepare("UPDATE membership_requests SET status = 'approved', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, requestId);
    const existing = db.prepare("SELECT id FROM memberships WHERE club_id = ? AND account_id = ?").get(request.club_id, request.account_id);
    if (!existing) {
      db.prepare("INSERT INTO memberships (club_id, account_id, role, created_at, updated_at) VALUES (?, ?, 'member', ?, ?)").run(
        request.club_id,
        request.account_id,
        now,
        now
      );
    }
  } else {
    db.prepare("UPDATE membership_requests SET status = 'rejected', reviewer_id = ?, review_time = ? WHERE id = ?").run(actor.id, now, requestId);
  }
}

export function listClubMembers(db, actor, clubId) {
  assertClubAdmin(db, clubId, actor);
  return db.prepare(
    `SELECT m.account_id, m.role, m.created_at, a.name, a.student_id, a.class_name
     FROM memberships m JOIN accounts a ON a.id = m.account_id
     WHERE m.club_id = ?
     ORDER BY m.role = 'admin' DESC, a.name`
  ).all(clubId).map((row) => ({
    accountId: row.account_id,
    role: row.role,
    joinedAt: row.created_at,
    name: row.name,
    studentId: row.student_id,
    className: row.class_name
  }));
}

export function setMemberRole(db, actor, clubId, accountId, role) {
  assertSuperAdmin(actor);
  if (!["admin", "member"].includes(role)) throw Errors.validation("社团身份不合法");
  const membership = db.prepare("SELECT * FROM memberships WHERE club_id = ? AND account_id = ?").get(clubId, accountId);
  if (!membership) throw Errors.notFound("该用户不是此社团成员");
  db.prepare("UPDATE memberships SET role = ?, updated_at = ? WHERE id = ?").run(role, Date.now(), membership.id);
}

export function listMyMemberships(db, accountId) {
  return db.prepare(
    `SELECT m.club_id AS clubId, m.role, c.name, c.status, c.description
     FROM memberships m JOIN clubs c ON c.id = m.club_id
     WHERE m.account_id = ? ORDER BY c.name`
  ).all(accountId);
}

export function listMyJoinRequests(db, accountId) {
  return db.prepare(
    `SELECT r.id, r.club_id AS clubId, r.status, r.submit_time, r.review_time, c.name
     FROM membership_requests r JOIN clubs c ON c.id = r.club_id
     WHERE r.account_id = ? ORDER BY r.submit_time DESC`
  ).all(accountId);
}
