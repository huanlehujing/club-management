import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { Empty, ErrorBox, Spinner } from "../components.jsx";
import { formatDate } from "../utils.js";

export default function Archives() {
  const navigate = useNavigate();
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api("/api/archives")
      .then((data) => setItems(data.items))
      .catch(setError);
  }, []);

  return (
    <div className="page">
      <div className="page-title">活动回顾</div>
      <div className="page-sub">活动结束后的照片与总结</div>
      <ErrorBox error={error} />
      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty title="还没有活动回顾" hint="活动结束后由主办社团整理上传。" />
      ) : (
        items.map((item) => (
          <div key={item.activityId} className="card" style={{ cursor: "pointer" }} onClick={() => navigate(`/archives/${item.activityId}`)}>
            <div className="card-title">{item.title}</div>
            <div className="muted" style={{ marginBottom: 8 }}>
              {formatDate(item.startTime)} · {item.location} · {item.photoCount} 张照片
            </div>
            {item.coverFileId ? (
              <img
                src={`/api/files/${item.coverFileId}`}
                alt="封面"
                style={{ width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 10 }}
              />
            ) : null}
            <p className="muted line-clamp-2" style={{ marginBottom: 0 }}>{item.summaryPreview}</p>
          </div>
        ))
      )}
    </div>
  );
}
