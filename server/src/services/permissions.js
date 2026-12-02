import { Errors } from "../errors.js";

export function isSuperAdmin(account) {
  return Boolean(account) && account.role === "super_admin";
}

export function isClubAdmin(db, clubId, accountId) {
  const row = db.prepare("SELECT role FROM memberships WHERE club_id = ? AND account_id = ?").get(clubId, accountId);
  return Boolean(row) && row.role === "admin";
}

export function assertClubAdmin(db, clubId, account) {
  if (isSuperAdmin(account)) return;
  if (!isClubAdmin(db, clubId, account.id)) throw Errors.forbidden("仅本社团管理员可以操作");
}

export function assertSuperAdmin(account) {
  if (!isSuperAdmin(account)) throw Errors.forbidden("仅超级管理员可以操作");
}

export function parseJsonArray(text) {
  return JSON.parse(text);
}
