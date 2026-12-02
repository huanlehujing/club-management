import { useState } from "react";
import { api } from "../../api.js";
import { ErrorBox } from "../../components.jsx";

export default function Accounts() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);

  async function search(event) {
    event.preventDefault();
    setError(null);
    setNotice("");
    try {
      const data = await api(`/api/admin/accounts?query=${encodeURIComponent(query)}`);
      setItems(data.items);
    } catch (err) {
      setError(err);
    }
  }

  async function reset(account) {
    if (!window.confirm(`把 ${account.name}（${account.studentId}）的密码重置为 123456？对方下次登录需要重新设置密码。`)) return;
    setBusyId(account.id);
    setError(null);
    try {
      await api(`/api/admin/accounts/${account.id}/reset-password`, { method: "POST" });
      setNotice(`${account.name} 的密码已重置为 123456`);
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h2 style={{ marginBottom: 14 }}>账号管理</h2>
      <ErrorBox error={error} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      <form className="card" onSubmit={search}>
        <div className="card-title">查找账号</div>
        <div className="chat-input-row" style={{ marginTop: 0 }}>
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="输入姓名或学号查找；留空显示前 50 个账号" />
          <button className="btn">查找</button>
        </div>
      </form>
      {items ? (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>姓名</th><th>学号</th><th>班级</th><th>操作</th></tr>
              </thead>
              <tbody>
                {items.map((account) => (
                  <tr key={account.id}>
                    <td>{account.name}</td>
                    <td>{account.studentId}</td>
                    <td>{account.className}</td>
                    <td>
                      <button className="btn btn-small btn-secondary" onClick={() => reset(account)} disabled={busyId === account.id}>
                        重置密码
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
