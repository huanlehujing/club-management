import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { ErrorBox, Spinner } from "../../components.jsx";

export default function ArchiveEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);
  const [activity, setActivity] = useState(null);
  const [archive, setArchive] = useState(null);
  const [summary, setSummary] = useState("");
  const [removedIds, setRemovedIds] = useState([]);
  const [newFiles, setNewFiles] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const detail = await api(`/api/activities/${id}`);
      setActivity(detail);
      let existing = null;
      try {
        existing = await api(`/api/archives/${id}`);
      } catch (err) {
        if (err.status !== 404) throw err;
        existing = null;
      }
      setArchive(existing);
      setSummary(existing?.summary ?? "");
      setRemovedIds([]);
      setNewFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    if (newFiles.length > 9) {
      setError(new Error("每次最多上传 9 张照片"));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const form = new FormData();
      form.append("summary", summary);
      if (archive) {
        const keepIds = archive.photos.map((photo) => photo.fileId).filter((fileId) => !removedIds.includes(fileId));
        form.append("keepPhotoIds", JSON.stringify(keepIds));
      }
      for (const file of newFiles) form.append("photos", file);
      await api(`/api/archives/${id}`, { method: "PUT", form });
      setNotice("活动回顾已保存");
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!activity) {
    return (
      <div>
        <ErrorBox error={error} onRetry={load} />
        {!error ? <Spinner /> : null}
      </div>
    );
  }

  const editable = ["finished", "archived"].includes(activity.status);

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>活动回顾：{activity.title}</h2>
        <button className="btn btn-secondary btn-small" onClick={() => navigate("/admin/activities")}>返回</button>
      </div>
      <ErrorBox error={error} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {!editable ? <div className="notice notice-warning">活动还没有标记为结束，暂时不能上传回顾。先到活动管理里标记结束。</div> : null}

      <div className="card">
        <div className="card-title">总结（必填，最多 5000 字）</div>
        <div className="field">
          <textarea rows={6} value={summary} onChange={(event) => setSummary(event.target.value)} disabled={!editable} />
        </div>

        <div className="card-title" style={{ fontSize: 15 }}>已有照片（{archive?.photos.length ?? 0} 张，最多 30 张）</div>
        {archive && archive.photos.length > 0 ? (
          <div className="photo-grid">
            {archive.photos.map((photo) => {
              const removed = removedIds.includes(photo.fileId);
              return (
                <button
                  key={photo.fileId}
                  type="button"
                  style={{ position: "relative", outline: removed ? "3px solid var(--danger)" : "none" }}
                  onClick={() => setRemovedIds(removed ? removedIds.filter((fileId) => fileId !== photo.fileId) : [...removedIds, photo.fileId])}
                  title={removed ? "点击恢复" : "点击移除"}
                >
                  <img src={`/api/files/${photo.fileId}`} alt={photo.name} style={{ opacity: removed ? 0.35 : 1 }} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="muted">还没有照片。点照片可标记移除，再次点击恢复。</div>
        )}

        <div className="card-title" style={{ fontSize: 15, marginTop: 14 }}>新增照片（每次最多 9 张）</div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          disabled={!editable}
          onChange={(event) => setNewFiles([...event.target.files])}
        />
        {newFiles.length > 0 ? <div className="muted" style={{ marginTop: 6 }}>将上传 {newFiles.length} 张新照片</div> : null}

        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn" onClick={save} disabled={!editable || busy}>{busy ? "保存中……" : "保存回顾"}</button>
        </div>
      </div>
    </div>
  );
}
