import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api.js";
import { Badge, ErrorBox, Modal, Spinner, StatusBadge } from "../components.jsx";
import { formatDateTime, LEAVE_LABELS, phaseBadge, remainingText, SIGNUP_LABELS } from "../utils.js";

export default function ActivityDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [activity, setActivity] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveReason, setLeaveReason] = useState("");

  const load = useCallback(async () => {
    try {
      const data = await api(`/api/activities/${id}`);
      setActivity(data);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function runAction(name, fn, successText) {
    setBusy(name);
    setError(null);
    setNotice("");
    try {
      await fn();
      if (successText) setNotice(successText);
      await load();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  if (!activity) {
    return (
      <div className="page">
        <ErrorBox error={error} onRetry={load} />
        {!error ? <Spinner label="正在加载活动……" /> : null}
      </div>
    );
  }

  const badge = phaseBadge(activity);
  const { my, permissions } = activity;
  const signupStatus = my.signup?.status ?? null;
  const inWindow = activity.phase === "ongoing";
  const leaveApproved = my.leave?.status === "approved";

  return (
    <div className="page">
      <div className="detail-hero">
        <div className="row between">
          <h1>{activity.title}</h1>
          <Badge tone={badge.tone}>{badge.text}</Badge>
        </div>
        <div className="club-tags">
          {activity.hostClubs.map((club) => (
            <span key={club.id} className="club-tag" style={{ background: "rgba(255,255,255,0.18)", color: "#fff" }}>
              {club.name}
            </span>
          ))}
        </div>
        <div className="muted">
          {formatDateTime(activity.startTime)} 至 {formatDateTime(activity.endTime)}
          <br />
          {activity.location}
        </div>
        <div className="detail-actions">
          {!my.signup && activity.openForSignup ? (
            <button
              className="btn"
              disabled={busy === "signup"}
              onClick={() =>
                runAction(
                  "signup",
                  () => api(`/api/activities/${id}/signup`, { method: "POST" }),
                  activity.needApproval ? "报名已提交，等待管理员审核" : "报名成功"
                )
              }
            >
              {activity.needApproval ? "报名（需审核）" : "立即报名"}
            </button>
          ) : null}
          {signupStatus && !leaveApproved ? (
            <button className="btn btn-secondary" disabled={busy === "leave"} onClick={() => setLeaveOpen(true)}>
              {my.leave ? "查看请假" : "请假"}
            </button>
          ) : null}
          {inWindow && signupStatus === "approved" && !leaveApproved ? (
            <button className="btn btn-secondary" onClick={() => navigate(`/checkin/code/${id}`)}>
              {my.checkedIn ? "已签到" : "出示签到码"}
            </button>
          ) : null}
          {permissions.isCheckinStaff && inWindow ? (
            <button className="btn btn-secondary" onClick={() => navigate(`/checkin/scan/${id}`)}>
              扫码签到
            </button>
          ) : null}
          {permissions.canManage ? (
            <button className="btn btn-secondary" onClick={() => navigate(`/admin/activities/${id}/edit`)}>
              管理这个活动
            </button>
          ) : null}
        </div>
      </div>

      <ErrorBox error={error} onRetry={load} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}

      <div className="card">
        <div className="card-title">我的报名状态</div>
        <div className="stack" style={{ fontSize: 14 }}>
          <div className="row between">
            <span className="muted">报名</span>
            {my.signup ? <StatusBadge status={my.signup.status} labels={SIGNUP_LABELS} /> : <span>未报名</span>}
          </div>
          <div className="row between">
            <span className="muted">请假</span>
            {my.leave ? <StatusBadge status={my.leave.status} labels={LEAVE_LABELS} /> : <span>没有请假</span>}
          </div>
          <div className="row between">
            <span className="muted">签到</span>
            <span>{my.checkedIn ? `已签到 ${formatDateTime(my.signTime)}` : "未签到"}</span>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">活动信息</div>
        <dl className="kv">
          <dt>开始时间</dt>
          <dd>{formatDateTime(activity.startTime)}</dd>
          <dt>结束时间</dt>
          <dd>{formatDateTime(activity.endTime)}</dd>
          <dt>地点</dt>
          <dd>{activity.location}</dd>
          <dt>报名截止</dt>
          <dd>{formatDateTime(activity.registrationDeadline)}</dd>
          <dt>名额</dt>
          <dd>
            {activity.approvedSignupCount} / {activity.maxParticipants} 人（{remainingText(activity)}）
          </dd>
          <dt>审核方式</dt>
          <dd>{activity.needApproval ? "报名需要管理员审核" : "报名直接通过"}</dd>
        </dl>
      </div>

      <div className="card">
        <div className="card-title">活动介绍</div>
        <div style={{ whiteSpace: "pre-wrap" }}>{activity.content}</div>
      </div>

      {activity.needReminder ? (
        <div className="card">
          <div className="card-title">活动提醒</div>
          <p className="muted" style={{ marginTop: 0 }}>
            同意后，活动开始前两小时会收到一次提醒。网页上记录的是你的提醒意愿；微信内收到消息需要在小程序里完成订阅授权。
          </p>
          <div className="row">
            <button
              className="btn btn-small"
              disabled={busy === "subscribe"}
              onClick={() => runAction("subscribe", () => api(`/api/activities/${id}/subscribe`, { method: "POST", body: { subscribed: true } }), "已记录提醒意愿")}
            >
              {my.subscribed ? "重新同意提醒" : "同意提醒"}
            </button>
            {my.subscribed ? (
              <button
                className="btn btn-small btn-secondary"
                disabled={busy === "unsubscribe"}
                onClick={() => runAction("unsubscribe", () => api(`/api/activities/${id}/subscribe`, { method: "POST", body: { subscribed: false } }), "已取消提醒意愿")}
              >
                不再提醒
              </button>
            ) : null}
            {my.subscribed ? <span className="muted">当前：已同意</span> : null}
          </div>
        </div>
      ) : null}

      {["ended", "finished", "archived"].includes(activity.phase) ? (
        <div className="card">
          <div className="card-title">活动回顾</div>
          <p className="muted" style={{ marginTop: 0 }}>照片与总结由主办社团整理。</p>
          <Link className="btn btn-secondary" to={`/archives/${activity.id}`}>查看回顾</Link>
        </div>
      ) : null}

      <Modal
        open={leaveOpen}
        title="提交请假"
        onClose={() => setLeaveOpen(false)}
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setLeaveOpen(false)}>取消</button>
            <button
              className="btn"
              disabled={busy === "leaveSubmit"}
              onClick={async () => {
                await runAction("leaveSubmit", () => api(`/api/activities/${id}/leave`, { method: "POST", body: { reason: leaveReason } }), "请假已提交，等待管理员审核");
                setLeaveOpen(false);
              }}
            >
              提交
            </button>
          </>
        }
      >
        {my.leave ? (
          <p>
            你已提交请假（{LEAVE_LABELS[my.leave.status]}），事由：{my.leave.reason}
            <br />
            同一活动只能提交一次请假。
          </p>
        ) : (
          <div className="field">
            <label>请假事由</label>
            <textarea value={leaveReason} onChange={(event) => setLeaveReason(event.target.value)} placeholder="请简单说明原因" />
          </div>
        )}
      </Modal>
    </div>
  );
}
