import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { Badge, ErrorBox, Spinner } from "../components.jsx";
import { formatDateTime, phaseBadge } from "../utils.js";

export default function ClubDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [joinRequests, setJoinRequests] = useState([]);

  const load = useCallback(async () => {
    try {
      const [clubData, requests] = await Promise.all([
        api(`/api/clubs/${id}`),
        api("/api/my/join-requests")
      ]);
      setData(clubData);
      setJoinRequests(requests.items.filter((item) => String(item.clubId) === String(id)));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/clubs/${id}/join`, { method: "POST" });
      setNotice("已提交加入申请，等待管理员处理");
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return (
      <div className="page">
        <ErrorBox error={error} onRetry={load} />
        {!error ? <Spinner /> : null}
      </div>
    );
  }

  const pendingRequest = joinRequests.find((item) => item.status === "pending");
  const rejectedRequest = joinRequests.find((item) => item.status === "rejected") && !pendingRequest;

  return (
    <div className="page">
      <div className="page-title">{data.club.name}</div>
      <div className="page-sub">{data.club.description || "这个社团还没有写简介。"}</div>
      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}

      <div className="card">
        <div className="card-title">加入状态</div>
        {data.myRole === "admin" ? (
          <Badge tone="role">我是这个社团的管理员</Badge>
        ) : data.myRole === "member" ? (
          <Badge tone="approved">我是这个社团的成员</Badge>
        ) : pendingRequest ? (
          <Badge tone="pending">申请处理中</Badge>
        ) : (
          <div className="stack">
            {rejectedRequest ? <div className="muted">上次申请未通过，可以重新申请。</div> : null}
            <button className="btn" style={{ width: "fit-content" }} onClick={join} disabled={busy}>
              {busy ? "提交中……" : "申请加入"}
            </button>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-title">这个社团的活动</div>
        {data.activities.length === 0 ? (
          <div className="muted">暂时没有活动。</div>
        ) : (
          <div className="list">
            {data.activities.map((activity) => {
              const badge = phaseBadge(activity);
              return (
                <div key={activity.id} className="list-item" style={{ cursor: "pointer" }} onClick={() => navigate(`/activities/${activity.id}`)}>
                  <div className="list-main">
                    <div className="list-title">{activity.title}</div>
                    <div className="list-sub">{formatDateTime(activity.startTime)} · {activity.location}</div>
                  </div>
                  <Badge tone={badge.tone}>{badge.text}</Badge>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
