import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { ErrorBox, Spinner } from "../../components.jsx";
import { formatDateTime, formatSize } from "../../utils.js";

export default function Backups() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api("/api/admin/backups");
      setItems(data.items);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function backup() {
    setBusy(true);
    setError(null);
    try {
      const result = await api("/api/admin/backups", { method: "POST" });
      setNotice(`已生成备份 ${result.fileName}（${formatSize(result.size)}）`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>数据备份</h2>
        <button className="btn" onClick={backup} disabled={busy}>{busy ? "备份中……" : "立即备份"}</button>
      </div>
      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      <p className="muted">每天凌晨 3 点自动备份，保留最近 7 份。恢复方法：停止服务，用备份文件替换 server/data/club.db，再重新启动。</p>
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className="card muted">还没有备份。</div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>文件名</th><th>大小</th><th>时间</th><th>操作</th></tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>{item.fileName}</td>
                    <td>{formatSize(item.size)}</td>
                    <td>{formatDateTime(item.createdAt)}</td>
                    <td>
                      <a className="btn btn-small btn-secondary" href={`/api/admin/backups/${item.id}/download`}>下载</a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
