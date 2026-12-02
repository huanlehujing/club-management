import { ApiError } from "../errors.js";
import { hashPassword } from "../security.js";

export const DEFAULT_PASSWORD = "123456";

export function serializeAccount(account) {
  return {
    id: account.id,
    studentId: account.student_id,
    name: account.name,
    className: account.class_name,
    role: account.role,
    mustChangePassword: Boolean(account.must_change_password)
  };
}

export function createAccount(db, { studentId, name, className, password = DEFAULT_PASSWORD, mustChangePassword = true, role = "member" }) {
  const { salt, hash } = hashPassword(password);
  const now = Date.now();
  const result = db.prepare(
    "INSERT INTO accounts (student_id, name, class_name, password_salt, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).run(studentId, name, className, salt, hash, role, mustChangePassword ? 1 : 0, now, now);
  return Number(result.lastInsertRowid);
}

export function getAccountById(db, id) {
  return db.prepare("SELECT * FROM accounts WHERE id = ?").get(id) || null;
}

export function maskStudentId(studentId) {
  const text = String(studentId);
  if (text.length <= 4) return `${text.slice(0, 1)}***`;
  return `${text.slice(0, 2)}${"*".repeat(Math.max(1, text.length - 4))}${text.slice(-2)}`;
}

export function importStudents(db, rows) {
  const created = [];
  const skipped = [];
  const conflicts = [];
  const now = Date.now();
  for (const [index, row] of rows.entries()) {
    const studentId = String(row.studentId ?? "").trim();
    const name = String(row.name ?? "").trim();
    const className = String(row.className ?? "").trim();
    const lineNumber = row.line ?? index + 1;
    if (!studentId || !name || !className) {
      conflicts.push({ line: lineNumber, studentId, reason: "学号、姓名、班级必须都填写" });
      continue;
    }
    if (studentId.length > 32 || name.length > 24 || className.length > 40) {
      conflicts.push({ line: lineNumber, studentId, reason: "字段长度超出限制" });
      continue;
    }
    const existing = db.prepare("SELECT * FROM accounts WHERE student_id = ?").get(studentId);
    if (existing) {
      if (existing.name === name && existing.class_name === className) {
        skipped.push({ line: lineNumber, studentId, name });
      } else {
        conflicts.push({ line: lineNumber, studentId, reason: `已存在同号账号（${existing.name} / ${existing.class_name}），资料不一致` });
      }
      continue;
    }
    const { salt, hash } = hashPassword(DEFAULT_PASSWORD);
    db.prepare(
      "INSERT INTO accounts (student_id, name, class_name, password_salt, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'member', 1, ?, ?)"
    ).run(studentId, name, className, salt, hash, now, now);
    created.push({ line: lineNumber, studentId, name });
  }
  return { created, skipped, conflicts };
}

export function assertValidProfile({ name, studentId, className }) {
  if (!name || name.length > 24) throw new ApiError("VALIDATION_FAILED", "姓名长度应为 1 至 24 个字符", 400);
  if (!studentId || studentId.length > 32) throw new ApiError("VALIDATION_FAILED", "学号长度应为 1 至 32 个字符", 400);
  if (!className || className.length > 40) throw new ApiError("VALIDATION_FAILED", "班级长度应为 1 至 40 个字符", 400);
}
