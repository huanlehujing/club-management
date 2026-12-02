import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { Badge, Empty, ErrorBox, Spinner } from "../components.jsx";
import { formatDateTime, phaseBadge, remainingText } from "../utils.js";

const PAGE_SIZE = 20;

export default function Activities() {
  const navigate = useNavigate();
  const [clubs, setClubs] = useState([]);
  const [selectedClubId, setSelectedClubId] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api("/api/clubs")
      .then((data) => setClubs(data.items.filter((club) => club.status === "active")))
      .catch(() => setClubs([]));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const query = new URLSearchParams({ page: "1", pageSize: String(PAGE_SIZE) });
    if (selectedClubId) query.set("hostClubId", selectedClubId);
    api(`/api/activities?${query}`)
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setTotal(data.total);
        setHasMore(data.hasMore);
        setPage(1);
      })
      .catch((err) => !cancelled && setError(err))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedClubId]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const query = new URLSearchParams({ page: String(page + 1), pageSize: String(PAGE_SIZE) });
      if (selectedClubId) query.set("hostClubId", selectedClubId);
      const data = await api(`/api/activities?${query}`);
      setItems((current) => current.concat(data.items));
      setHasMore(data.hasMore);
      setPage((current) => current + 1);
    } catch (err) {
      setError(err);
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div className="page">
      <div className="page-title">全校活动</div>
      <div className="page-sub">不加入社团也能报名，按主办社团筛选</div>

      <div className="chip-row">
        <button className={`chip ${selectedClubId === "" ? "active" : ""}`} onClick={() => setSelectedClubId("")}>
          全部
        </button>
        {clubs.map((club) => (
          <button
            key={club.id}
            className={`chip ${String(club.id) === selectedClubId ? "active" : ""}`}
            onClick={() => setSelectedClubId(String(club.id))}
          >
            {club.name}
          </button>
        ))}
      </div>

      <ErrorBox error={error} onRetry={() => setSelectedClubId((value) => value)} />

      {loading ? (
        <Spinner label="正在加载活动……" />
      ) : items.length === 0 ? (
        <Empty title="暂时没有活动" hint="换个社团看看，或稍后再来。" />
      ) : (
        <>
          <div className="muted" style={{ marginBottom: 10 }}>共 {total} 场活动</div>
          {items.map((activity) => {
            const badge = phaseBadge(activity);
            const percent = activity.maxParticipants > 0 ? Math.min(100, Math.round((activity.approvedSignupCount / activity.maxParticipants) * 100)) : 0;
            return (
              <div key={activity.id} className="activity-card" onClick={() => navigate(`/activities/${activity.id}`)}>
                <div className="activity-head">
                  <div>
                    <div className="activity-title">{activity.title}</div>
                    <div className="club-tags">
                      {activity.hostClubs.map((club) => (
                        <span key={club.id} className="club-tag">{club.name}</span>
                      ))}
                    </div>
                  </div>
                  <Badge tone={badge.tone}>{badge.text}</Badge>
                </div>
                <div className="activity-meta">
                  <span>{formatDateTime(activity.startTime)}</span>
                  <span>{activity.location}</span>
                  <span>报名截止 {formatDateTime(activity.registrationDeadline)}</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${percent}%` }} />
                </div>
                <div className="capacity-line">
                  <span>{activity.approvedSignupCount} / {activity.maxParticipants} 人已报名</span>
                  <span>{remainingText(activity)}</span>
                </div>
              </div>
            );
          })}
          <div style={{ textAlign: "center", marginTop: 14 }}>
            {hasMore ? (
              <button className="btn btn-secondary" onClick={loadMore} disabled={loadingMore}>
                {loadingMore ? "正在加载……" : "加载更多"}
              </button>
            ) : (
              <span className="muted">已经显示全部活动</span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
