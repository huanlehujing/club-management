import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { Empty, ErrorBox, Spinner, StatusBadge } from "../components.jsx";
import { formatDateTime, LEAVE_LABELS, SIGNUP_LABELS } from "../utils.js";

export default function MyRegistrations() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api("/api/my/registrations")
      .then((data) => setItems(data.items))
      .catch(setError);
  }, []);

  return (
    <div className="page">
      <div className="page-title">我的报名与请假</div>
      <div className="page-sub">报名、排队、请假的处理结果都在这里</div>
      <ErrorBox error={error} />
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty title="还没有记录" hint="去活动页报名一个感兴趣的活动吧。" action={<Link className="btn" to="/activities">去看活动</Link>} />
      ) : (
        items.map((item) => (
          <div key={item.id} className="card" style={{ marginBottom: 10 }}>
            <div className="row between">
              <Link to={`/activities/${item.activityId}`} style={{ fontWeight: 700, color: "var(--ink)" }}>
                {item.activity.title}
              </Link>
              {item.type === "signup" ? (
                <StatusBadge status={item.status} labels={SIGNUP_LABELS} />
              ) : (
                <span>
                  <span className="muted">请假 </span>
                  <StatusBadge status={item.status} labels={LEAVE_LABELS} />
                </span>
              )}
            </div>
            <div className="muted" style={{ marginTop: 6 }}>
              {formatDateTime(item.activity.startTime)} · {item.activity.location}
            </div>
            {item.type === "leave" && item.reason ? <div className="muted">事由：{item.reason}</div> : null}
          </div>
        ))
      )}
    </div>
  );
}
