import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { Badge, ErrorBox, Modal, Spinner } from "../../components.jsx";
import { formatDateTime } from "../../utils.js";

const EMPTY_FORM = {
  name: "",
  baseUrl: "https://api.deepseek.com",
  model: "deepseek-chat",
  apiKey: "",
  priority: 1,
  priceInputPerMillion: 0,
  priceOutputPerMillion: 0
};

export default function AiLines() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api("/api/admin/ai/lines");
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
    setBusy("create");
    setError(null);
    try {
      await api("/api/admin/ai/lines", {
        method: "POST",
        body: {
          ...form,
          priority: Number(form.priority),
          priceInputPerMillion: Number(form.priceInputPerMillion),
          priceOutputPerMillion: Number(form.priceOutputPerMillion)
        }
      });
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      setNotice("线路已添加");
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    setBusy("edit");
    setError(null);
    try {
      const body = {
        name: editing.name,
        baseUrl: editing.baseUrl,
        model: editing.model,
        priority: Number(editing.priority),
        enabled: editing.enabled,
        priceInputPerMillion: Number(editing.priceInputPerMillion),
        priceOutputPerMillion: Number(editing.priceOutputPerMillion)
      };
      if (editing.apiKey) body.apiKey = editing.apiKey;
      await api(`/api/admin/ai/lines/${editing.id}`, { method: "PATCH", body });
      setEditing(null);
      setNotice("线路已更新");
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function test(line) {
    setBusy(`test-${line.id}`);
    setError(null);
    setNotice("");
    try {
      const result = await api(`/api/admin/ai/lines/${line.id}/test`, { method: "POST" });
      setNotice(`线路「${line.name}」测试通过：${result.reply}（${result.durationMs} ms）`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function reset(line) {
    setBusy(`reset-${line.id}`);
    try {
      await api(`/api/admin/ai/lines/${line.id}`, { method: "PATCH", body: { resetCooldown: true } });
      setNotice(`线路「${line.name}」已恢复为正常状态`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function remove(line) {
    if (!window.confirm(`删除线路「${line.name}」？`)) return;
    setBusy(`del-${line.id}`);
    try {
      await api(`/api/admin/ai/lines/${line.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>AI 线路</h2>
        <button className="btn" onClick={() => setCreateOpen(true)}>添加线路</button>
      </div>
      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      <p className="muted">
        按优先顺序调用：排在前面的线路连续失败 3 次会暂停 10 分钟并自动切到后面的线路；10 分钟后自动回头重试。密钥加密保存在数据库，界面只显示尾号。
      </p>

      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="card muted">还没有线路。提示：DeepSeek 的接口地址填 https://api.deepseek.com，模型名填 deepseek-chat。</div>
      ) : (
        <div className="stack">
          {items.map((line) => (
            <div key={line.id} className="card" style={{ marginBottom: 0 }}>
              <div className="row between">
                <div>
                  <span style={{ fontWeight: 700 }}>{line.name}</span>
                  <span className="muted" style={{ marginLeft: 8 }}>优先级 {line.priority} · {line.model}</span>
                </div>
                <div className="row">
                  {line.enabled ? null : <Badge tone="closed">已停用</Badge>}
                  {line.state === "cooldown" && line.cooldownUntil > Date.now() ? (
                    <Badge tone="critical">冷却至 {formatDateTime(line.cooldownUntil)}</Badge>
                  ) : (
                    <Badge tone="approved">正常</Badge>
                  )}
                </div>
              </div>
              <div className="muted" style={{ marginTop: 6 }}>
                {line.baseUrl} · 密钥 {line.apiKeyHint} · 累计调用 {line.totalCalls} 次 · 连续失败 {line.consecutiveFailures} 次
              </div>
              {line.lastError ? <div className="muted">最近错误：{line.lastError}</div> : null}
              <div className="actions" style={{ justifyContent: "flex-start", marginTop: 10 }}>
                <button className="btn btn-small" onClick={() => test(line)} disabled={Boolean(busy)}>测试</button>
                <button className="btn btn-small btn-secondary" onClick={() => setEditing({ ...line, apiKey: "" })}>编辑</button>
                {line.state === "cooldown" ? (
                  <button className="btn btn-small btn-secondary" onClick={() => reset(line)} disabled={Boolean(busy)}>恢复</button>
                ) : null}
                <button className="btn btn-small btn-danger" onClick={() => remove(line)} disabled={Boolean(busy)}>删除</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={createOpen} title="添加线路" onClose={() => setCreateOpen(false)}>
        <form onSubmit={create}>
          <div className="field"><label>名称</label><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="例如：主线路 DeepSeek" required /></div>
          <div className="field"><label>接口地址（OpenAI 兼容）</label><input value={form.baseUrl} onChange={(event) => setForm({ ...form, baseUrl: event.target.value })} required /></div>
          <div className="field"><label>模型名称</label><input value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} required /></div>
          <div className="field"><label>API Key（保存后只显示尾号）</label><input type="password" value={form.apiKey} onChange={(event) => setForm({ ...form, apiKey: event.target.value })} required /></div>
          <div className="field-row">
            <div className="field"><label>优先级（越小越先调用）</label><input type="number" min={1} max={100} value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} /></div>
            <div className="field"><label>输入价格（元 / 百万 token）</label><input type="number" min={0} step="0.01" value={form.priceInputPerMillion} onChange={(event) => setForm({ ...form, priceInputPerMillion: event.target.value })} /></div>
          </div>
          <div className="field"><label>输出价格（元 / 百万 token）</label><input type="number" min={0} step="0.01" value={form.priceOutputPerMillion} onChange={(event) => setForm({ ...form, priceOutputPerMillion: event.target.value })} /></div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>取消</button>
            <button className="btn" disabled={busy === "create"}>保存</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editing)} title="编辑线路" onClose={() => setEditing(null)}>
        {editing ? (
          <form onSubmit={saveEdit}>
            <div className="field"><label>名称</label><input value={editing.name} onChange={(event) => setEditing({ ...editing, name: event.target.value })} required /></div>
            <div className="field"><label>接口地址</label><input value={editing.baseUrl} onChange={(event) => setEditing({ ...editing, baseUrl: event.target.value })} required /></div>
            <div className="field"><label>模型名称</label><input value={editing.model} onChange={(event) => setEditing({ ...editing, model: event.target.value })} required /></div>
            <div className="field"><label>替换 API Key（留空表示不修改）</label><input type="password" value={editing.apiKey} onChange={(event) => setEditing({ ...editing, apiKey: event.target.value })} /></div>
            <div className="field-row">
              <div className="field"><label>优先级</label><input type="number" min={1} max={100} value={editing.priority} onChange={(event) => setEditing({ ...editing, priority: event.target.value })} /></div>
              <div className="field">
                <label>启用状态</label>
                <select value={editing.enabled ? "yes" : "no"} onChange={(event) => setEditing({ ...editing, enabled: event.target.value === "yes" })}>
                  <option value="yes">启用</option>
                  <option value="no">停用</option>
                </select>
              </div>
            </div>
            <div className="field-row">
              <div className="field"><label>输入价格</label><input type="number" min={0} step="0.01" value={editing.priceInputPerMillion} onChange={(event) => setEditing({ ...editing, priceInputPerMillion: event.target.value })} /></div>
              <div className="field"><label>输出价格</label><input type="number" min={0} step="0.01" value={editing.priceOutputPerMillion} onChange={(event) => setEditing({ ...editing, priceOutputPerMillion: event.target.value })} /></div>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>取消</button>
              <button className="btn" disabled={busy === "edit"}>保存</button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
