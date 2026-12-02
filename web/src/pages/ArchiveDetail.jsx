import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api.js";
import { ErrorBox, Spinner } from "../components.jsx";
import { formatDate } from "../utils.js";

export default function ArchiveDetail() {
  const { activityId } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [viewer, setViewer] = useState(null);

  useEffect(() => {
    api(`/api/archives/${activityId}`)
      .then(setData)
      .catch(setError);
  }, [activityId]);

  if (!data) {
    return (
      <div className="page">
        <ErrorBox error={error} />
        {!error ? <Spinner /> : null}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-title">{data.title}</div>
      <div className="page-sub">{formatDate(data.startTime)} · {data.location}</div>

      <div className="card">
        <div className="card-title">总结</div>
        <div style={{ whiteSpace: "pre-wrap" }}>{data.summary}</div>
      </div>

      <div className="card">
        <div className="card-title">照片（{data.photos.length} 张）</div>
        {data.photos.length === 0 ? (
          <div className="muted">这次活动没有上传照片。</div>
        ) : (
          <div className="photo-grid">
            {data.photos.map((photo) => (
              <button key={photo.fileId} onClick={() => setViewer(`/api/files/${photo.fileId}`)}>
                <img src={`/api/files/${photo.fileId}`} alt={photo.name || "活动照片"} loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>

      {viewer ? (
        <div className="photo-viewer" onClick={() => setViewer(null)}>
          <img src={viewer} alt="活动照片大图" />
        </div>
      ) : null}
    </div>
  );
}
