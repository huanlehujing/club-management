import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorBox } from "../components.jsx";

export default function ChangePassword() {
  const { account, refresh } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      setError(new Error("两次输入的新密码不一致"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/change-password", { method: "POST", body: { currentPassword, newPassword } });
      await refresh();
      navigate("/activities", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <form className="login-card" onSubmit={submit}>
        <div className="login-title">修改密码</div>
        <div className="login-sub">
          {account?.mustChangePassword ? "首次登录需要先修改初始密码，修改完成后才能使用其他功能。" : "请输入当前密码并设置新密码。"}
        </div>
        <ErrorBox error={error} />
        <div className="field">
          <label>当前密码</label>
          <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required />
        </div>
        <div className="field">
          <label>新密码（8 至 64 个字符，不能是 123456）</label>
          <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required />
        </div>
        <div className="field">
          <label>再次输入新密码</label>
          <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required />
        </div>
        <button className="btn" style={{ width: "100%" }} disabled={busy}>
          {busy ? "保存中……" : "保存新密码"}
        </button>
      </form>
    </div>
  );
}
