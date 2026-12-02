import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { Badge, Empty, ErrorBox, Spinner } from "../../components.jsx";
import { ALERT_LEVEL_LABELS, formatDateTime } from "../../utils.js";

const FILTERS = [
  { key: "open", label: "未处理" },
  { key: "seen", label: "已读" },
  { key: "resolved", label: "已解决" },
  { key: "", label: "全部" }
];

export default function Alerts() {
  const [filter, setFilter] = useState("open");
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    try {
      const query = filter ? `?status=${filter}&pageSize=50` : "?pageSize=50";
      const result = await api(`/api/admin/alerts${query}`);
      setData(result);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(id, status) {
    try {
      await api(`/api/admin/alerts/${id}/status`, { method: "POST", body: { status } });
      await load();
    } catch (err) {
      setError(err);
    }
  }

  return (
    <div>
      <h2 style={{ marginBottom: 14 }}>告警中心</h2>
      <div className="chip-row">
        {FILTERS.map((item) => (
          <button key={item.key} className={`chip ${filter === item.key ? "active" : ""}`} onClick={() => setFilter(item.key)}>
            {item.label}
          </button>
        ))}
      </div>
      <ErrorBox error={error} onRetry={load} />
      {!data ? (
        <Spinner />
      ) : data.items.length === 0 ? (
        <Empty title="没有告警" hint="系统运行正常。" />
      ) : (
        <div className="stack">
          {data.items.map((alert) => (
            <div key={alert.id} className="card" style={{ marginBottom: 0 }}>
              <div className="row between">
                <div className="row">
                  <Badge tone={alert.level}>{ALERT_LEVEL_LABELS[alert.level] ?? alert.level}</Badge>
                  <span style={{ fontWeight: 700 }}>{alert.title}</span>
                </div>
                <span className="muted">{formatDateTime(alert.createdAt)}</span>
              </div>
              {alert.body ? <div style={{ whiteSpace: "pre-wrap", marginTop: 8, fontSize: 14 }}>{alert.body}</div> : null}
              <div className="actions" style={{ marginTop: 10, justifyContent: "flex-start" }}>
                {alert.status !== "seen" && alert.status !== "resolved" ? (
                  <button className="btn btn-small btn-secondary" onClick={() => setStatus(alert.id, "seen")}>标记已读</button>
                ) : null}
                {alert.status !== "resolved" ? (
                  <button className="btn btn-small" onClick={() => setStatus(alert.id, "resolved")}>标记已解决</button>
                ) : (
                  <button className="btn btn-small btn-secondary" onClick={() => setStatus(alert.id, "open")}>重新打开</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
