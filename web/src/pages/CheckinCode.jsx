import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api.js";
import { ErrorBox, Spinner } from "../components.jsx";

export default function CheckinCode() {
  const { id } = useParams();
  const [code, setCode] = useState(null);
  const [error, setError] = useState(null);
  const [checkedIn, setCheckedIn] = useState(false);
  const [remaining, setRemaining] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await api(`/api/activities/${id}/checkin-code`);
      setCode(data);
      setError(null);
    } catch (err) {
      if (err.code === "ALREADY_CHECKED") {
        setCheckedIn(true);
        setError(null);
        return;
      }
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!code) return undefined;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.round((code.expiresAt - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 1) load();
    }, 1000);
    return () => clearInterval(timer);
  }, [code, load]);

  if (checkedIn) {
    return (
      <div className="page">
        <div className="card" style={{ textAlign: "center", marginTop: 40 }}>
          <div className="card-title">已签到</div>
          <p className="muted">这次活动的签到已经完成。</p>
          <Link className="btn btn-secondary" to={`/activities/${id}`}>返回活动</Link>
        </div>
      </div>
    );
  }

  if (!code) {
    return (
      <div className="page">
        <ErrorBox error={error} onRetry={load} />
        {!error ? <Spinner label="正在生成签到码……" /> : null}
      </div>
    );
  }

  return (
    <div className="page">
      <div className="qr-card">
        <div className="card-title">{code.activityTitle}</div>
        <img src={code.qrDataUrl} alt="签到码" />
        <div className="qr-countdown">{remaining} 秒后自动刷新，请把二维码交给签到员扫描</div>
        <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
          <Link className="btn btn-secondary btn-small" to={`/activities/${id}`}>返回活动</Link>
        </div>
      </div>
    </div>
  );
}
