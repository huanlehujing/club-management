import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { Badge, ErrorBox, Modal, Spinner } from "../../components.jsx";
import { formatDateTime } from "../../utils.js";

export default function ApiTokens() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [form, setForm] = useState({ name: "", scope: "read" });
  const [created, setCreated] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api("/api/admin/api-tokens");
      setItems(data.items);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function create(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await api("/api/admin/api-tokens", { method: "POST", body: form });
      setCreated(data);
      setForm({ name: "", scope: "read" });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function revoke(token) {
    if (!window.confirm(`吊销令牌「${token.name}」？吊销后立即失效。`)) return;
    try {
      await api(`/api/admin/api-tokens/${token.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div>
      <h2 style={{ marginBottom: 14 }}>接口令牌（给外部 AI 运维用）</h2>
      <ErrorBox error={error} onRetry={load} />
      <p className="muted">
        只读令牌只能查数据（巡检、读指标）；读写令牌可以调用管理操作，所有操作都会写审计日志。令牌只显示一次，请立即保存。
      </p>
      <form className="card" onSubmit={create}>
        <div className="card-title">新建令牌</div>
        <div className="field-row">
          <div className="field">
            <label>名称</label>
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="例如：巡检机器人" required />
          </div>
          <div className="field">
            <label>权限</label>
            <select value={form.scope} onChange={(event) => setForm({ ...form, scope: event.target.value })}>
              <option value="read">只读（只能查询）</option>
              <option value="write">读写（可执行管理操作）</option>
            </select>
          </div>
        </div>
        <button className="btn" disabled={busy}>生成令牌</button>
      </form>

      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="card muted">还没有令牌。</div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>名称</th><th>权限</th><th>令牌</th><th>创建时间</th><th>最近使用</th><th>状态</th><th>操作</th></tr>
              </thead>
              <tbody>
                {items.map((token) => (
                  <tr key={token.id}>
                    <td>{token.name}</td>
                    <td>{token.scope === "read" ? "只读" : "读写"}</td>
                    <td>{token.tokenHint}</td>
                    <td>{formatDateTime(token.createdAt)}</td>
                    <td>{token.lastUsedAt ? formatDateTime(token.lastUsedAt) : "未使用"}</td>
                    <td>{token.revoked ? <Badge tone="closed">已吊销</Badge> : <Badge tone="approved">有效</Badge>}</td>
                    <td>
                      {token.revoked ? null : (
                        <button className="btn btn-small btn-secondary" onClick={() => revoke(token)}>吊销</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={Boolean(created)} title="令牌已生成（只显示这一次）" onClose={() => setCreated(null)}>
        <p>请立即复制保存，关闭后无法再次查看：</p>
        <div className="field">
          <input readOnly value={created?.token ?? ""} onFocus={(event) => event.target.select()} />
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button
            className="btn"
            onClick={async () => {
              await navigator.clipboard.writeText(created.token);
            }}
          >
            复制
          </button>
        </div>
      </Modal>
    </div>
  );
}
