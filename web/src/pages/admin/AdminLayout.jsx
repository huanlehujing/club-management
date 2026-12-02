import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../auth.jsx";

export default function AdminLayout() {
  const auth = useAuth();
  const location = useLocation();
  if (auth.loading) return null;
  if (!auth.canAdmin) return <Navigate to="/activities" replace />;
  if (!auth.isSuperAdmin && location.pathname === "/admin") return <Navigate to="/admin/activities" replace />;

  const items = [
    ...(auth.isSuperAdmin
      ? [
          { to: "/admin", label: "监控", end: true },
          { to: "/admin/alerts", label: "告警" }
        ]
      : []),
    { to: "/admin/clubs", label: "社团" },
    { to: "/admin/activities", label: "活动" },
    ...(auth.isSuperAdmin
      ? [
          { to: "/admin/students", label: "新生导入" },
          { to: "/admin/accounts", label: "账号" },
          { to: "/admin/ai", label: "AI 控制台" },
          { to: "/admin/ai/lines", label: "AI 线路" },
          { to: "/admin/ai/prompts", label: "提示词" },
          { to: "/admin/backups", label: "备份" },
          { to: "/admin/tokens", label: "接口令牌" }
        ]
      : [])
  ];

  const renderLinks = () =>
    items.map((item) => (
      <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? "active" : "")}>
        {item.label}
      </NavLink>
    ));

  return (
    <div className="admin-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">社团管理后台</div>
        <nav>{renderLinks()}</nav>
        <div className="sidebar-footer">
          <Link to="/activities">返回活动页</Link>
          <button className="btn btn-ghost" style={{ padding: 0, textAlign: "left" }} onClick={auth.logout}>
            退出登录
          </button>
        </div>
      </aside>
      <div style={{ flex: 1, minWidth: 0 }}>
        <nav className="mobile-nav">{renderLinks()}</nav>
        <main className="admin-main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
