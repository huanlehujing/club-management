import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { Badge, ErrorBox, Spinner, StatusBadge } from "../../components.jsx";
import { formatDateTime, LEAVE_LABELS, SIGNUP_LABELS } from "../../utils.js";

export default function RegistrationReview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState("signup");
  const [status, setStatus] = useState("");
  const [items, setItems] = useState(null);
  const [selected, setSelected] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api(`/api/activities/${id}/registrations?type=${tab}`);
      setItems(data.items);
      setSelected([]);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id, tab]);

  useEffect(() => {
    load();
  }, [load]);

  async function review(registrationId, decision) {
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/api/activities/${id}/registrations/${registrationId}/review`, { method: "POST", body: { decision } });
      setNotice(`处理结果：${result.status === "waitlisted" ? "名额已满，进入排队" : result.status === "approved" ? "已通过" : result.status === "rejected" ? "未通过" : result.status}`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function batch(decision) {
    if (selected.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/api/activities/${id}/registrations/review-batch`, {
        method: "POST",
        body: { registrationIds: selected, decision }
      });
      setNotice(`批量处理完成，共 ${result.results.length} 条`);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function exportList() {
    setBusy(true);
    setError(null);
    try {
      const result = await api(`/api/activities/${id}/export`);
      window.open(`/api/files/${result.fileId}`, "_blank");
      setNotice("名单已生成，正在新窗口打开；浏览器可能会下载这个 Excel 文件");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const labels = tab === "signup" ? SIGNUP_LABELS : LEAVE_LABELS;
  const statusOptions =
    tab === "signup"
      ? [
          { key: "", label: "全部" },
          { key: "pending", label: "待审核" },
          { key: "approved", label: "报名成功" },
          { key: "waitlisted", label: "排队中" },
          { key: "rejected", label: "未通过" }
        ]
      : [
          { key: "", label: "全部" },
          { key: "pending", label: "待审核" },
          { key: "approved", label: "已同意" },
          { key: "rejected", label: "未同意" }
        ];
  const filtered = (items ?? []).filter((item) => (status ? item.status === status : true));
  const selectableIds = filtered.filter((item) => item.status === "pending").map((item) => item.id);

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>报名与请假审核</h2>
        <div className="row">
          <button className="btn btn-secondary btn-small" onClick={exportList} disabled={busy}>导出 Excel</button>
          <button className="btn btn-secondary btn-small" onClick={() => navigate("/admin/activities")}>返回</button>
        </div>
      </div>
      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}

      <div className="tabs">
        <button className={tab === "signup" ? "active" : ""} onClick={() => { setTab("signup"); setStatus(""); }}>报名</button>
        <button className={tab === "leave" ? "active" : ""} onClick={() => { setTab("leave"); setStatus(""); }}>请假</button>
      </div>

      <div className="chip-row">
        {statusOptions.map((option) => (
          <button key={option.key} className={`chip ${status === option.key ? "active" : ""}`} onClick={() => setStatus(option.key)}>
            {option.label}
          </button>
        ))}
      </div>

      {filtered.length > 0 ? (
        <div className="card">
          <div className="row between">
            <div className="row">
              <label className="checkbox-field" style={{ marginBottom: 0 }}>
                <input
                  type="checkbox"
                  checked={selectableIds.length > 0 && selected.length === selectableIds.length}
                  onChange={(event) => setSelected(event.target.checked ? selectableIds : [])}
                />
                全选待审核
              </label>
              <span className="muted">已选 {selected.length} 条</span>
            </div>
            <div className="row">
              <button className="btn btn-small" onClick={() => batch("approve")} disabled={busy || selected.length === 0}>批量通过</button>
              <button className="btn btn-small btn-secondary" onClick={() => batch("reject")} disabled={busy || selected.length === 0}>批量拒绝</button>
            </div>
          </div>
        </div>
      ) : null}

      {!items ? (
        <Spinner />
      ) : filtered.length === 0 ? (
        <div className="muted">没有符合条件的记录。</div>
      ) : (
        <div className="stack">
          {filtered.map((item) => (
            <div key={item.id} className="card" style={{ marginBottom: 0 }}>
              <div className="row between">
                <div className="row">
                  {item.status === "pending" ? (
                    <input
                      type="checkbox"
                      checked={selected.includes(item.id)}
                      onChange={(event) =>
                        setSelected(event.target.checked ? [...selected, item.id] : selected.filter((value) => value !== item.id))
                      }
                    />
                  ) : (
                    <span style={{ width: 18, display: "inline-block" }} />
                  )}
                  <span style={{ fontWeight: 600 }}>{item.name}</span>
                  <span className="muted">{item.studentId} · {item.className}</span>
                  <StatusBadge status={item.status} labels={labels} />
                </div>
                <span className="muted">提交 {formatDateTime(item.submitTime)}</span>
              </div>
              {item.reason ? <div className="muted" style={{ marginTop: 6 }}>请假事由：{item.reason}</div> : null}
              <div className="actions" style={{ justifyContent: "flex-start", marginTop: 10 }}>
                {item.status === "pending" ? (
                  <>
                    <button className="btn btn-small" onClick={() => review(item.id, "approve")} disabled={busy}>通过</button>
                    <button className="btn btn-small btn-secondary" onClick={() => review(item.id, "reject")} disabled={busy}>拒绝</button>
                  </>
                ) : null}
                {tab === "signup" && ["approved", "waitlisted"].includes(item.status) ? (
                  <button className="btn btn-small btn-secondary" onClick={() => review(item.id, "reject")} disabled={busy}>
                    {item.status === "approved" ? "移出正式名单" : "拒绝排队"}
                  </button>
                ) : null}
                {tab === "leave" && item.status === "approved" ? <Badge tone="approved">请假已通过，保留名额</Badge> : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
