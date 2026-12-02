import { useRef, useState } from "react";
import { api } from "../../api.js";
import { ErrorBox } from "../../components.jsx";

export default function StudentsImport() {
  const fileRef = useRef(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function upload(event) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError(new Error("请选择 Excel 文件"));
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const data = await api("/api/admin/students/import", { method: "POST", form });
      setResult(data);
      fileRef.current.value = "";
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h2 style={{ marginBottom: 14 }}>新生名单导入</h2>
      <ErrorBox error={error} />
      <div className="card">
        <div className="card-title">上传 Excel</div>
        <p className="muted" style={{ marginTop: 0 }}>
          表头第一行需要包含三列：学号、姓名、班级。导入后每个学生自动创建账号，初始密码 123456，首次登录必须改密。
        </p>
        <form onSubmit={upload}>
          <input ref={fileRef} type="file" accept=".xlsx" />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn" disabled={busy}>{busy ? "导入中……" : "开始导入"}</button>
          </div>
        </form>
      </div>

      {result ? (
        <>
          <div className="grid-3">
            <div className="stat-card">
              <div className="stat-label">新建账号</div>
              <div className="stat-value">{result.created.length}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">已存在跳过</div>
              <div className="stat-value">{result.skipped.length}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">冲突行</div>
              <div className="stat-value">{result.conflicts.length}</div>
            </div>
          </div>
          {result.conflicts.length > 0 ? (
            <div className="card">
              <div className="card-title">需要处理的冲突</div>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr><th>行号</th><th>学号</th><th>原因</th></tr>
                  </thead>
                  <tbody>
                    {result.conflicts.map((conflict, index) => (
                      <tr key={index}>
                        <td>{conflict.line}</td>
                        <td>{conflict.studentId || "（空）"}</td>
                        <td>{conflict.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
