import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db.js";
import { createAccount } from "../src/services/accounts.js";

const args = process.argv.slice(2);
const studentId = args[0];
if (!studentId) {
  console.error("用法一（账号已存在）：npm run make-admin -- <学号>");
  console.error("用法二（创建第一个管理员）：npm run make-admin -- <学号> <姓名> <班级> <密码>");
  process.exit(1);
}

const config = loadConfig();
const db = openDatabase(config);

const row = db.prepare("SELECT id, name FROM accounts WHERE student_id = ?").get(studentId);
if (row) {
  db.prepare("UPDATE accounts SET role = 'super_admin', updated_at = ? WHERE id = ?").run(Date.now(), row.id);
  console.log(`${row.name}（${studentId}）已设为超级管理员`);
  db.close();
  process.exit(0);
}

const name = args[1];
const className = args[2];
const password = args[3];
if (!name || !className || !password) {
  console.error(`没有找到学号为 ${studentId} 的账号。要直接创建管理员，请提供：学号 姓名 班级 密码`);
  console.error("示例：npm run make-admin -- 90000001 管理员 信息中心 admin-pass-123");
  process.exit(1);
}
if (password.length < 8 || password === "123456") {
  console.error("密码至少 8 个字符，且不能是 123456");
  process.exit(1);
}
createAccount(db, { studentId, name, className, password, mustChangePassword: false, role: "super_admin" });
console.log(`已创建超级管理员：${name}（${studentId}），密码为你设置的密码`);
db.close();
