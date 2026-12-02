import { Router } from "express";
import { Errors } from "../errors.js";
import { assertValidProfile, serializeAccount } from "../services/accounts.js";
import { writeAudit } from "../audit.js";

export function profileRouter({ db }) {
  const router = Router();

  router.put("/profile", (req, res) => {
    const { name, studentId, className } = req.body || {};
    assertValidProfile({ name: String(name ?? "").trim(), studentId: String(studentId ?? "").trim(), className: String(className ?? "").trim() });
    const trimmedId = String(studentId).trim();
    const owner = db.prepare("SELECT id FROM accounts WHERE student_id = ?").get(trimmedId);
    if (owner && owner.id !== req.account.id) {
      throw Errors.conflict("STUDENT_ID_TAKEN", "该学号已被其他账号使用");
    }
    db.prepare("UPDATE accounts SET name = ?, student_id = ?, class_name = ?, updated_at = ? WHERE id = ?").run(
      String(name).trim(),
      trimmedId,
      String(className).trim(),
      Date.now(),
      req.account.id
    );
    writeAudit(db, { actorType: "account", actorId: req.account.id, action: "update_profile" });
    const row = db.prepare("SELECT * FROM accounts WHERE id = ?").get(req.account.id);
    res.json({ ok: true, data: { account: serializeAccount(row) } });
  });

  return router;
}
