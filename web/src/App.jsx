import { BrowserRouter, Routes, Route, Navigate, NavLink, Outlet, Link } from "react-router-dom";
import { AuthProvider, RequireAuth, useAuth } from "./auth.jsx";
import Login from "./pages/Login.jsx";
import ChangePassword from "./pages/ChangePassword.jsx";
import Activities from "./pages/Activities.jsx";
import ActivityDetail from "./pages/ActivityDetail.jsx";
import MyRegistrations from "./pages/MyRegistrations.jsx";
import Clubs from "./pages/Clubs.jsx";
import ClubDetail from "./pages/ClubDetail.jsx";
import MyClubs from "./pages/MyClubs.jsx";
import Profile from "./pages/Profile.jsx";
import Archives from "./pages/Archives.jsx";
import ArchiveDetail from "./pages/ArchiveDetail.jsx";
import CheckinCode from "./pages/CheckinCode.jsx";
import CheckinScan from "./pages/CheckinScan.jsx";
import AdminLayout from "./pages/admin/AdminLayout.jsx";
import Dashboard from "./pages/admin/Dashboard.jsx";
import Alerts from "./pages/admin/Alerts.jsx";
import AdminClubs from "./pages/admin/AdminClubs.jsx";
import AdminActivities from "./pages/admin/AdminActivities.jsx";
import ActivityEditor from "./pages/admin/ActivityEditor.jsx";
import RegistrationReview from "./pages/admin/RegistrationReview.jsx";
import CheckinStaffPage from "./pages/admin/CheckinStaffPage.jsx";
import ArchiveEdit from "./pages/admin/ArchiveEdit.jsx";
import StudentsImport from "./pages/admin/StudentsImport.jsx";
import Accounts from "./pages/admin/Accounts.jsx";
import AiConsole from "./pages/admin/AiConsole.jsx";
import AiLines from "./pages/admin/AiLines.jsx";
import AiPrompts from "./pages/admin/AiPrompts.jsx";
import Backups from "./pages/admin/Backups.jsx";
import ApiTokens from "./pages/admin/ApiTokens.jsx";

function StudentLayout() {
  const { account } = useAuth();
  return (
    <div className="student-shell">
      <header className="topbar">
        <span className="topbar-brand">校园社团</span>
        <span className="topbar-user">{account?.name}</span>
      </header>
      <main className="student-main">
        <Outlet />
      </main>
      <nav className="bottom-nav">
        <NavLink to="/activities">活动</NavLink>
        <NavLink to="/clubs">社团</NavLink>
        <NavLink to="/archives">回顾</NavLink>
        <NavLink to="/profile">我的</NavLink>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/change-password"
            element={
              <RequireAuth allowMustChange>
                <ChangePassword />
              </RequireAuth>
            }
          />
          <Route
            path="/"
            element={
              <RequireAuth>
                <Navigate to="/activities" replace />
              </RequireAuth>
            }
          />
          <Route
            element={
              <RequireAuth>
                <StudentLayout />
              </RequireAuth>
            }
          >
            <Route path="/activities" element={<Activities />} />
            <Route path="/activities/:id" element={<ActivityDetail />} />
            <Route path="/registrations" element={<MyRegistrations />} />
            <Route path="/clubs" element={<Clubs />} />
            <Route path="/clubs/:id" element={<ClubDetail />} />
            <Route path="/my/clubs" element={<MyClubs />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/archives" element={<Archives />} />
            <Route path="/archives/:activityId" element={<ArchiveDetail />} />
          </Route>
          <Route
            path="/checkin/code/:id"
            element={
              <RequireAuth>
                <CheckinCode />
              </RequireAuth>
            }
          />
          <Route
            path="/checkin/scan/:id"
            element={
              <RequireAuth>
                <CheckinScan />
              </RequireAuth>
            }
          />
          <Route
            path="/admin"
            element={
              <RequireAuth>
                <AdminLayout />
              </RequireAuth>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="alerts" element={<Alerts />} />
            <Route path="clubs" element={<AdminClubs />} />
            <Route path="activities" element={<AdminActivities />} />
            <Route path="activities/new" element={<ActivityEditor />} />
            <Route path="activities/:id/edit" element={<ActivityEditor />} />
            <Route path="activities/:id/registrations" element={<RegistrationReview />} />
            <Route path="activities/:id/staff" element={<CheckinStaffPage />} />
            <Route path="activities/:id/archive" element={<ArchiveEdit />} />
            <Route path="students" element={<StudentsImport />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="ai" element={<AiConsole />} />
            <Route path="ai/lines" element={<AiLines />} />
            <Route path="ai/prompts" element={<AiPrompts />} />
            <Route path="backups" element={<Backups />} />
            <Route path="tokens" element={<ApiTokens />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
