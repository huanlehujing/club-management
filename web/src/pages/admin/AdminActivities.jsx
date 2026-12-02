import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../../api.js";
import { useAuth } from "../../auth.jsx";
import { Badge, Empty, ErrorBox, Spinner } from "../../components.jsx";
import { formatDateTime, phaseBadge } from "../../utils.js";

export default function AdminActivities() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [onlyMine, setOnlyMine] = useState(!auth.isSuperAdmin);

  const load = useCallback(async () => {
    try {
      const data = await api("/api/activities?page=1&pageSize=100");
      setItems(data.items);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function canManage(activity) {
    if (auth.isSuperAdmin) return true;
    const firstHost = activity.hostClubIds[0];
    return auth.adminClubs.some((club) => club.clubId === firstHost);
  }

  async function markStatus(activity, status) {
    try {
      await api(`/api/activities/${activity.id}`, { method: "PATCH", body: { status } });
      setNotice(status === "finished" ? "活动已标记为结束" : "活动已标记为回顾已整理");
      await load();
    } catch (err) {
      setError(err);
    }
  }

  async function remove(activity) {
    if (!window.confirm(`确定删除活动「${activity.title}」？删除前会先给订阅了提醒的用户发送取消通知。`)) return;
    try {
      await api(`/api/activities/${activity.id}`, { method: "DELETE" });
      setNotice("活动已删除");
      await load();
    } catch (err) {
      setError(err);
    }
  }

  const visible = (items ?? []).filter((activity) => (onlyMine ? canManage(activity) : true));

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>活动管理</h2>
        <button className="btn" onClick={() => navigate("/admin/activities/new")}>新建活动</button>
      </div>
      <div className="chip-row">
        <button className={`chip ${onlyMine ? "active" : ""}`} onClick={() => setOnlyMine(true)}>我负责的</button>
        <button className={`chip ${!onlyMine ? "active" : ""}`} onClick={() => setOnlyMine(false)}>全部活动</button>
      </div>
      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}

      {!items ? (
        <Spinner />
      ) : visible.length === 0 ? (
        <Empty title="没有活动" hint="点右上角新建一个活动。" />
      ) : (
        <div className="stack">
          {visible.map((activity) => {
            const badge = phaseBadge(activity);
            const manage = canManage(activity);
            const started = Date.now() >= activity.startTime;
            const now = Date.now();
            return (
              <div key={activity.id} className="card" style={{ marginBottom: 0 }}>
                <div className="row between">
                  <div>
                    <Link to={`/activities/${activity.id}`} style={{ fontWeight: 700, color: "var(--ink)" }}>{activity.title}</Link>
                    <div className="list-sub">
                      {activity.hostClubs.map((club) => club.name).join(" / ")} · {formatDateTime(activity.startTime)} · {activity.location}
                    </div>
                    <div className="list-sub">报名 {activity.approvedSignupCount}/{activity.maxParticipants}{activity.needApproval ? " · 需审核" : ""}</div>
                  </div>
                  <Badge tone={badge.tone}>{badge.text}</Badge>
                </div>
                {manage ? (
                  <div className="actions" style={{ marginTop: 10, justifyContent: "flex-start" }}>
                    <Link className="btn btn-small btn-secondary" to={`/admin/activities/${activity.id}/edit`}>编辑</Link>
                    <Link className="btn btn-small btn-secondary" to={`/admin/activities/${activity.id}/registrations`}>报名与请假</Link>
                    <Link className="btn btn-small btn-secondary" to={`/admin/activities/${activity.id}/staff`}>签到员</Link>
                    <Link className="btn btn-small btn-secondary" to={`/admin/activities/${activity.id}/archive`}>活动回顾</Link>
                    {now >= activity.endTime && activity.status !== "finished" && activity.status !== "archived" ? (
                      <button className="btn btn-small" onClick={() => markStatus(activity, "finished")}>标记已结束</button>
                    ) : null}
                    {activity.status === "finished" ? (
                      <button className="btn btn-small btn-secondary" onClick={() => markStatus(activity, "archived")}>标记回顾已整理</button>
                    ) : null}
                    {!started ? (
                      <button className="btn btn-small btn-danger" onClick={() => remove(activity)}>删除</button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
