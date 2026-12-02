import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ErrorBox, SuccessBox } from "../components.jsx";

export default function Profile() {
  const auth = useAuth();
  const navigate = useNavigate();
  const account = auth.account;
  const [name, setName] = useState(account?.name ?? "");
  const [studentId, setStudentId] = useState(account?.studentId ?? "");
  const [className, setClassName] = useState(account?.className ?? "");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await api("/api/profile", { method: "PUT", body: { name, studentId, className } });
      await auth.refresh();
      setNotice("资料已保存");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function doLogout() {
    await auth.logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="page">
      <div className="page-title">我的</div>
      <div className="page-sub">账号：{account?.studentId}</div>

      <div className="card">
        <div className="card-title">快捷入口</div>
        <div className="stack">
          <Link to="/registrations">我的报名与请假</Link>
          <Link to="/my/clubs">我的社团与申请</Link>
          <Link to="/change-password">修改密码</Link>
          {auth.canAdmin ? (
            <Link to="/admin" style={{ fontWeight: 700 }}>
              进入管理后台
            </Link>
          ) : null}
        </div>
      </div>

      <form className="card" onSubmit={save}>
        <div className="card-title">个人资料</div>
        <ErrorBox error={error} />
        <SuccessBox text={notice} />
        <div className="field">
          <label>姓名</label>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </div>
        <div className="field">
          <label>学号</label>
          <input value={studentId} onChange={(event) => setStudentId(event.target.value)} />
        </div>
        <div className="field">
          <label>班级</label>
          <input value={className} onChange={(event) => setClassName(event.target.value)} />
        </div>
        <div className="row">
          <button className="btn" disabled={busy}>{busy ? "保存中……" : "保存"}</button>
          <button type="button" className="btn btn-secondary" onClick={doLogout}>退出登录</button>
        </div>
      </form>
    </div>
  );
}
