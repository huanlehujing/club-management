import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api.js";
import { Badge, ErrorBox, Spinner } from "../../components.jsx";
import { formatDateTime } from "../../utils.js";

export default function AiConsole() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [chatError, setChatError] = useState(null);
  const [pendingOps, setPendingOps] = useState(null);
  const [opsError, setOpsError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [patrolBusy, setPatrolBusy] = useState(false);
  const [patrolNotice, setPatrolNotice] = useState("");
  const threadRef = useRef(null);

  const loadOps = useCallback(async () => {
    try {
      const data = await api("/api/admin/ai/pending-ops?status=pending");
      setPendingOps(data.items);
      setOpsError(null);
    } catch (err) {
      setOpsError(err);
    }
  }, []);

  useEffect(() => {
    loadOps();
  }, [loadOps]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [messages]);

  async function send(event) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const history = [...messages.filter((message) => message.role !== "error"), { role: "user", content: text }];
    setMessages([...history, { role: "pending", content: "正在思考……" }]);
    setInput("");
    setBusy(true);
    setChatError(null);
    try {
      const data = await api("/api/admin/ai/chat", {
        method: "POST",
        body: { messages: history.map((message) => ({ role: message.role, content: message.content })) }
      });
      setMessages([...history, { role: "assistant", content: data.reply }]);
      await loadOps();
    } catch (err) {
      setChatError(err);
      setMessages([...history, { role: "error", content: err.message }]);
    } finally {
      setBusy(false);
    }
  }

  async function confirmOp(op) {
    setBusy(true);
    setOpsError(null);
    try {
      await api(`/api/admin/ai/pending-ops/${op.id}/confirm`, { method: "POST" });
      await loadOps();
    } catch (err) {
      setOpsError(err);
    } finally {
      setBusy(false);
    }
  }

  async function rejectOp(op) {
    setBusy(true);
    setOpsError(null);
    try {
      await api(`/api/admin/ai/pending-ops/${op.id}/reject`, { method: "POST" });
      await loadOps();
    } catch (err) {
      setOpsError(err);
    } finally {
      setBusy(false);
    }
  }

  async function runPatrol() {
    setPatrolBusy(true);
    setPatrolNotice("");
    setChatError(null);
    try {
      const data = await api("/api/admin/ai/patrol", { method: "POST" });
      setPatrolNotice(data.report);
    } catch (err) {
      setChatError(err);
    } finally {
      setPatrolBusy(false);
    }
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>AI 控制台</h2>
        <div className="row">
          <Link className="btn btn-secondary btn-small" to="/admin/alerts">巡检记录</Link>
          <button className="btn btn-small" onClick={runPatrol} disabled={patrolBusy}>
            {patrolBusy ? "巡检中……" : "立即巡检"}
          </button>
        </div>
      </div>
      {patrolNotice ? <div className="notice notice-success">{patrolNotice}</div> : null}

      <div className="grid-2">
        <div className="card">
          <div className="card-title">管理辅助对话</div>
          <ErrorBox error={chatError} />
          <div className="chat-thread" ref={threadRef}>
            {messages.length === 0 ? (
              <div className="muted">
                可以问它：现在有哪些待审核？本周报名情况如何？帮我给下次活动写一条通知。要改数据的请求会先生成待确认操作。
              </div>
            ) : (
              messages.map((message, index) => (
                <div key={index} className={`chat-msg ${message.role === "pending" ? "assistant" : message.role}`}>
                  {message.content}
                </div>
              ))
            )}
          </div>
          <form className="chat-input-row" onSubmit={send}>
            <input value={input} onChange={(event) => setInput(event.target.value)} placeholder="问点什么……" disabled={busy} />
            <button className="btn" disabled={busy}>{busy ? "处理中" : "发送"}</button>
          </form>
        </div>

        <div className="card">
          <div className="card-title">待确认操作（AI 只能建议，你点确认才执行）</div>
          <ErrorBox error={opsError} onRetry={loadOps} />
          {!pendingOps ? (
            <Spinner />
          ) : pendingOps.length === 0 ? (
            <div className="muted">没有待确认操作。</div>
          ) : (
            <div className="stack">
              {pendingOps.map((op) => (
                <div key={op.id} className="card" style={{ marginBottom: 0, padding: 14 }}>
                  <div className="row between">
                    <Badge tone="pending">{op.action}</Badge>
                    <span className="muted">{formatDateTime(op.createdAt)}</span>
                  </div>
                  <div style={{ fontWeight: 600, marginTop: 6 }}>{op.summary}</div>
                  <pre className="prompt-body" style={{ maxHeight: 120, marginTop: 6 }}>{JSON.stringify(op.params, null, 2)}</pre>
                  <div className="actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    <button className="btn btn-small" onClick={() => confirmOp(op)} disabled={busy}>确认执行</button>
                    <button className="btn btn-small btn-secondary" onClick={() => rejectOp(op)} disabled={busy}>拒绝</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
