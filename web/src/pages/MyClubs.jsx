import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { Badge, Empty, ErrorBox, Spinner, StatusBadge } from "../components.jsx";

export default function MyClubs() {
  const [memberships, setMemberships] = useState(null);
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([api("/api/my/memberships"), api("/api/my/join-requests")])
      .then(([membershipData, requestData]) => {
        setMemberships(membershipData.items);
        setRequests(requestData.items);
      })
      .catch(setError);
  }, []);

  return (
    <div className="page">
      <div className="page-title">我的社团</div>
      <div className="page-sub">一个人可以加入多个社团，各自独立身份</div>
      <ErrorBox error={error} />
      {!memberships ? (
        <Spinner />
      ) : (
        <>
          <div className="card">
            <div className="card-title">已加入的社团</div>
            {memberships.length === 0 ? (
              <Empty title="还没有加入社团" hint="先去社团目录看看。" action={<Link className="btn" to="/clubs">浏览社团</Link>} />
            ) : (
              <div className="list">
                {memberships.map((membership) => (
                  <div key={membership.clubId} className="list-item">
                    <div className="list-main">
                      <Link className="list-title" to={`/clubs/${membership.clubId}`} style={{ color: "var(--ink)" }}>
                        {membership.name}
                      </Link>
                      <div className="list-sub">{membership.description}</div>
                    </div>
                    {membership.role === "admin" ? <Badge tone="role">管理员</Badge> : <Badge tone="approved">成员</Badge>}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <div className="card-title">加入申请记录</div>
            {requests.length === 0 ? (
              <div className="muted">还没有提交过申请。</div>
            ) : (
              <div className="list">
                {requests.map((request) => (
                  <div key={request.id} className="list-item">
                    <div className="list-main">
                      <div className="list-title">{request.name}</div>
                      <div className="list-sub">提交时间 {new Date(request.submitTime).toLocaleString()}</div>
                    </div>
                    <StatusBadge status={request.status} labels={{ pending: "处理中", approved: "已通过", rejected: "未通过" }} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
