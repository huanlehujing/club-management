import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { ErrorBox } from "../components.jsx";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [studentId, setStudentId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await login(studentId.trim(), password);
      navigate(data.mustChangePassword ? "/change-password" : "/activities", { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login-shell">
      <form className="login-card" onSubmit={submit}>
        <div className="login-title">校园社团</div>
        <div className="login-sub">用学号登录，参加全校活动</div>
        <ErrorBox error={error} />
        <div className="field">
          <label>学号</label>
          <input value={studentId} onChange={(event) => setStudentId(event.target.value)} autoComplete="username" required />
        </div>
        <div className="field">
          <label>密码</label>
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
        </div>
        <button className="btn" style={{ width: "100%" }} disabled={busy}>
          {busy ? "登录中……" : "登录"}
        </button>
        <p className="muted" style={{ marginTop: 14 }}>忘记密码请联系社团管理员重置。</p>
      </form>
    </div>
  );
}
