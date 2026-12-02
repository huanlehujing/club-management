import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api.js";
import { Badge, ErrorBox, Spinner } from "../../components.jsx";
import { ALERT_LEVEL_LABELS, formatDateTime } from "../../utils.js";

function Stat({ label, value, hint }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint ? <div className="stat-hint">{hint}</div> : null}
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [patrolBusy, setPatrolBusy] = useState(false);
  const [patrolNotice, setPatrolNotice] = useState("");
  const [patrolError, setPatrolError] = useState(null);

  const load = useCallback(async () => {
    try {
      const result = await api("/api/admin/dashboard");
      setData(result);
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  async function runPatrol() {
    setPatrolBusy(true);
    setPatrolNotice("");
    setPatrolError(null);
    try {
      const result = await api("/api/admin/ai/patrol", { method: "POST" });
      setPatrolNotice(`巡检完成：${result.report}`);
      await load();
    } catch (err) {
      setPatrolError(err);
    } finally {
      setPatrolBusy(false);
    }
  }

  if (!data) {
    return (
      <div>
        <h2>监控面板</h2>
        <ErrorBox error={error} onRetry={load} />
        {!error ? <Spinner label="正在加载监控数据……" /> : null}
      </div>
    );
  }

  const uptimeHours = Math.floor(data.web.uptimeSeconds / 3600);
  const lineStateText = (line) => {
    if (!line.enabled) return <Badge tone="closed">已停用</Badge>;
    if (line.state === "cooldown" && line.cooldownUntil > Date.now()) return <Badge tone="critical">冷却中</Badge>;
    return <Badge tone="approved">正常</Badge>;
  };

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>监控面板</h2>
        <div className="row">
          <button className="btn btn-secondary btn-small" onClick={load}>刷新</button>
          <button className="btn btn-small" onClick={runPatrol} disabled={patrolBusy}>
            {patrolBusy ? "巡检中……" : "立即巡检"}
          </button>
        </div>
      </div>
      <ErrorBox error={error} onRetry={load} />
      <ErrorBox error={patrolError} />
      {patrolNotice ? <div className="notice notice-success">{patrolNotice}</div> : null}

      <div className="card">
        <div className="card-title">网站运行状态</div>
        <div className="grid-3">
          <Stat label="近 24 小时请求" value={data.web.requests24h} />
          <Stat label="服务端错误" value={data.web.serverErrors24h} hint="状态码 5xx" />
          <Stat label="客户端错误" value={data.web.clientErrors24h} hint="状态码 4xx" />
          <Stat label="在线会话" value={data.web.activeSessions} />
          <Stat label="已运行" value={`${uptimeHours} 小时`} hint={`调度心跳 ${formatDateTime(data.web.schedulerHeartbeat) || "无"}`} />
        </div>
        {data.web.slowestPaths.length > 0 ? (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr><th>最慢接口</th><th>调用次数</th><th>平均耗时</th><th>最慢</th></tr>
              </thead>
              <tbody>
                {data.web.slowestPaths.map((row) => (
                  <tr key={row.path}>
                    <td>{row.path}</td>
                    <td>{row.calls}</td>
                    <td>{row.avg_ms} ms</td>
                    <td>{row.max_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <div className="card">
        <div className="card-title">AI 线路状态</div>
        <div className="row" style={{ marginBottom: 10 }}>
          <span className="muted">今日调用 {data.ai.runsToday} 次，失败 {data.ai.failuresToday} 次</span>
          <Link to="/admin/ai">待确认操作 {data.ai.pendingOps} 条</Link>
        </div>
        {data.ai.lines.length === 0 ? (
          <div className="muted">
            还没有配置线路。<Link to="/admin/ai/lines">去添加</Link>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>线路</th><th>状态</th><th>连续失败</th><th>今日调用</th><th>今日花费</th><th>密钥</th></tr>
              </thead>
              <tbody>
                {data.ai.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{line.name}<div className="list-sub">{line.model}</div></td>
                    <td>{lineStateText(line)}</td>
                    <td>{line.consecutiveFailures}</td>
                    <td>{line.todayCalls}</td>
                    <td>¥{line.costToday}</td>
                    <td>{line.apiKeyHint}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-title">业务数据概况</div>
          <div className="grid-3">
            <Stat label="账号" value={data.business.accounts} />
            <Stat label="活跃社团" value={data.business.clubs} />
            <Stat label="已发布活动" value={data.business.activities.published} />
            <Stat label="报名成功" value={data.business.registrations.approved} />
            <Stat label="待审报名" value={data.business.registrations.pending} />
            <Stat label="待审请假" value={data.business.registrations.leavesPending} />
            <Stat label="待审入社" value={data.business.pendingMembershipRequests} />
            <Stat label="累计签到" value={data.business.attendance} />
            <Stat label="排队中" value={data.business.registrations.waitlisted} />
          </div>
        </div>

        <div className="card">
          <div className="card-title">备份与告警</div>
          <div className="list">
            <div className="list-item">
              <div className="list-main">
                <div className="list-title">最近备份</div>
                <div className="list-sub">{data.backups.lastBackupAt ? formatDateTime(data.backups.lastBackupAt) : "还没有备份"}</div>
              </div>
              <Link to="/admin/backups" className="btn btn-small btn-secondary">管理</Link>
            </div>
            <div className="list-item">
              <div className="list-main">
                <div className="list-title">未处理告警</div>
                <div className="list-sub">
                  {["critical", "warning", "info"].map((level) => `${ALERT_LEVEL_LABELS[level]} ${data.alerts.byLevel[level] ?? 0}`).join(" · ")}
                </div>
              </div>
              <Link to="/admin/alerts" className="btn btn-small btn-secondary">查看</Link>
            </div>
            {data.alerts.latest.slice(0, 5).map((alert) => (
              <div key={alert.id} className="list-item">
                <div className="list-main">
                  <div className="list-title">{alert.title}</div>
                  <div className="list-sub">{formatDateTime(alert.created_at ?? alert.createdAt)}</div>
                </div>
                <Badge tone={alert.level}>{ALERT_LEVEL_LABELS[alert.level]}</Badge>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-title">未来 48 小时的活动</div>
        {data.upcoming.length === 0 ? (
          <div className="muted">这两天没有活动。</div>
        ) : (
          <div className="list">
            {data.upcoming.map((activity) => (
              <div key={activity.id} className="list-item">
                <div className="list-main">
                  <div className="list-title">{activity.title}</div>
                  <div className="list-sub">{formatDateTime(activity.startTime)} · 报名 {activity.approved}/{activity.maxParticipants}</div>
                </div>
                <Link className="btn btn-small btn-secondary" to={`/admin/activities/${activity.id}/registrations`}>名单</Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
