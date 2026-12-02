import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";
import { Empty, ErrorBox, Spinner } from "../components.jsx";

export default function Clubs() {
  const navigate = useNavigate();
  const [clubs, setClubs] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api("/api/clubs")
      .then((data) => setClubs(data.items.filter((club) => club.status === "active")))
      .catch(setError);
  }, []);

  return (
    <div className="page">
      <div className="page-title">社团目录</div>
      <div className="page-sub">选择一个社团查看详情并提交加入申请</div>
      <ErrorBox error={error} />
      {!clubs ? (
        <Spinner />
      ) : clubs.length === 0 ? (
        <Empty title="还没有社团" hint="等管理员创建社团后再来看看。" />
      ) : (
        clubs.map((club) => (
          <div key={club.id} className="card" style={{ cursor: "pointer", marginBottom: 10 }} onClick={() => navigate(`/clubs/${club.id}`)}>
            <div className="card-title">{club.name}</div>
            <div className="muted line-clamp-2">{club.description || "这个社团还没有写简介。"}</div>
          </div>
        ))
      )}
    </div>
  );
}
