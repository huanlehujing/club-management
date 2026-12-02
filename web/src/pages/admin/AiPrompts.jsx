import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { Badge, ErrorBox, Spinner } from "../../components.jsx";
import { formatDateTime } from "../../utils.js";

const NODES = [
  { key: "patrol", label: "运维巡检员" },
  { key: "assistant", label: "管理辅助" }
];

export default function AiPrompts() {
  const [node, setNode] = useState("patrol");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState("");
  const [rollout, setRollout] = useState(100);
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api(`/api/admin/ai/prompts?node=${node}`);
      setItems(data.items);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [node]);

  useEffect(() => {
    load();
  }, [load]);

  const primary = items?.find((item) => item.isPrimary) ?? items?.[0] ?? null;
  const candidate = items?.find((item) => item.status === "published" && !item.isPrimary) ?? null;

  function startDraftFromPrimary() {
    setDraft(primary?.content ?? "");
  }

  async function createVersion() {
    setBusy("create");
    setError(null);
    try {
      const result = await api("/api/admin/ai/prompts", { method: "POST", body: { node, content: draft } });
      setNotice(`已创建第 ${result.version} 版草稿，确认没问题后点发布`);
      setDraft("");
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function publish(version) {
    setBusy(`publish-${version.id}`);
    setError(null);
    try {
      await api(`/api/admin/ai/prompts/${version.id}/publish`, { method: "POST", body: { rolloutPercent: Number(rollout) } });
      setNotice(Number(rollout) >= 100 ? `第 ${version.version} 版已全量发布，立即生效` : `第 ${version.version} 版已按 ${rollout}% 灰度发布`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  return (
    <div>
      <h2 style={{ marginBottom: 14 }}>系统提示词</h2>
      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}

      <div className="tabs">
        {NODES.map((item) => (
          <button key={item.key} className={node === item.key ? "active" : ""} onClick={() => setNode(item.key)}>
            {item.label}
          </button>
        ))}
      </div>

      <div className="card">
        <div className="card-title">当前生效</div>
        {!items ? (
          <Spinner />
        ) : primary ? (
          <>
            <div className="row" style={{ marginBottom: 8 }}>
              <Badge tone="approved">主要版本 v{primary.version}</Badge>
              {candidate ? <Badge tone="pending">灰度中 v{candidate.version}（{candidate.rolloutPercent}%）</Badge> : null}
            </div>
            <pre className="prompt-body">{primary.content}</pre>
          </>
        ) : (
          <div className="muted">还没有版本。</div>
        )}
      </div>

      <div className="card">
        <div className="card-title">新建版本</div>
        <div className="row" style={{ marginBottom: 10 }}>
          <button className="btn btn-small btn-secondary" onClick={startDraftFromPrimary}>用当前版本填充</button>
        </div>
        <div className="field">
          <textarea rows={10} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="在这里写新版本提示词……" />
        </div>
        <button className="btn" onClick={createVersion} disabled={busy === "create" || !draft.trim()}>保存为新草稿</button>
      </div>

      <div className="card">
        <div className="card-title">全部版本</div>
        <div className="row" style={{ marginBottom: 10 }}>
          <span className="muted">发布时的灰度比例：</span>
          <input
            type="number"
            min={0}
            max={100}
            value={rollout}
            onChange={(event) => setRollout(event.target.value)}
            style={{ width: 90, padding: "6px 10px", border: "1px solid var(--border)", borderRadius: 8 }}
          />
          <span className="muted">% 的请求会落到灰度版本，其余走主要版本；填 100 表示全量切换</span>
        </div>
        {!items ? null : items.length === 0 ? (
          <div className="muted">还没有版本。</div>
        ) : (
          <div className="stack">
            {items.map((version) => (
              <div key={version.id} className="card" style={{ marginBottom: 0, padding: 14 }}>
                <div className="row between">
                  <div className="row">
                    <span style={{ fontWeight: 700 }}>v{version.version}</span>
                    {version.status === "published" ? (
                      version.isPrimary ? <Badge tone="approved">主要版本</Badge> : <Badge tone="pending">灰度 {version.rolloutPercent}%</Badge>
                    ) : version.status === "draft" ? (
                      <Badge tone="closed">草稿</Badge>
                    ) : (
                      <Badge tone="closed">已归档</Badge>
                    )}
                  </div>
                  <span className="muted">{formatDateTime(version.publishedAt ?? version.createdAt)}</span>
                </div>
                <pre className="prompt-body" style={{ maxHeight: 140, marginTop: 8 }}>{version.content}</pre>
                {version.status !== "published" || !version.isPrimary ? (
                  <div className="actions" style={{ justifyContent: "flex-start", marginTop: 8 }}>
                    <button className="btn btn-small" onClick={() => publish(version)} disabled={Boolean(busy)}>
                      发布（{rollout}%）
                    </button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
