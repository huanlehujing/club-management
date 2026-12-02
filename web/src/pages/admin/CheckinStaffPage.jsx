import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { ErrorBox, Spinner } from "../../components.jsx";

export default function CheckinStaffPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [staffIds, setStaffIds] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [activity, registrations] = await Promise.all([
        api(`/api/activities/${id}`),
        api(`/api/activities/${id}/registrations?type=signup&status=approved`)
      ]);
      setDetail(activity);
      setStaffIds(activity.checkinStaffIds);
      setCandidates(registrations.items);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/activities/${id}`, { method: "PATCH", body: { checkinStaffIds: staffIds } });
      setNotice("签到员已保存");
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <div>
        <ErrorBox error={error} onRetry={load} />
        {!error ? <Spinner /> : null}
      </div>
    );
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>指定签到员：{detail.title}</h2>
        <button className="btn btn-secondary btn-small" onClick={() => navigate("/admin/activities")}>返回</button>
      </div>
      <ErrorBox error={error} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      <div className="card">
        <div className="card-title">从报名成功的成员里选择签到员</div>
        {candidates.length === 0 ? (
          <div className="muted">还没有报名成功的成员。</div>
        ) : (
          <div className="grid-2">
            {candidates.map((candidate) => (
              <label key={candidate.accountId} className="checkbox-field" style={{ marginBottom: 0 }}>
                <input
                  type="checkbox"
                  checked={staffIds.includes(candidate.accountId)}
                  onChange={() =>
                    setStaffIds(staffIds.includes(candidate.accountId) ? staffIds.filter((value) => value !== candidate.accountId) : [...staffIds, candidate.accountId])
                  }
                />
                {candidate.name}（{candidate.studentId}，{candidate.className}）
              </label>
            ))}
          </div>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn" onClick={save} disabled={busy}>保存签到员</button>
        </div>
      </div>
    </div>
  );
}
