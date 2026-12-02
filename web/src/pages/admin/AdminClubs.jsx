import { useCallback, useEffect, useState } from "react";
import { api } from "../../api.js";
import { useAuth } from "../../auth.jsx";
import { Badge, Empty, ErrorBox, Modal, Spinner, StatusBadge } from "../../components.jsx";

export default function AdminClubs() {
  const auth = useAuth();
  const [clubs, setClubs] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [members, setMembers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });
  const [editClub, setEditClub] = useState(null);

  const loadClubs = useCallback(async () => {
    try {
      const data = await api("/api/clubs");
      const visible = auth.isSuperAdmin ? data.items : data.items.filter((club) => auth.adminClubs.some((mine) => mine.clubId === club.id));
      setClubs(visible);
      if (!selectedId && visible.length > 0) setSelectedId(String(visible[0].id));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [auth.isSuperAdmin, auth.adminClubs, selectedId]);

  const loadDetail = useCallback(async () => {
    if (!selectedId) return;
    try {
      const [memberData, requestData] = await Promise.all([
        api(`/api/clubs/${selectedId}/members`),
        api(`/api/clubs/${selectedId}/requests?status=pending`)
      ]);
      setMembers(memberData.items);
      setRequests(requestData.items);
    } catch (err) {
      setError(err);
    }
  }, [selectedId]);

  useEffect(() => {
    loadClubs();
  }, [loadClubs]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  async function createClub(event) {
    event.preventDefault();
    try {
      await api("/api/admin/clubs", { method: "POST", body: form });
      setCreateOpen(false);
      setForm({ name: "", description: "" });
      setNotice("社团已创建");
      await loadClubs();
    } catch (err) {
      setError(err);
    }
  }

  async function saveEdit(event) {
    event.preventDefault();
    try {
      await api(`/api/admin/clubs/${editClub.id}`, { method: "PATCH", body: { name: editClub.name, description: editClub.description, status: editClub.status } });
      setEditClub(null);
      setNotice("社团信息已更新");
      await loadClubs();
    } catch (err) {
      setError(err);
    }
  }

  async function reviewRequest(requestId, decision) {
    try {
      await api(`/api/clubs/${selectedId}/requests/${requestId}/review`, { method: "POST", body: { decision } });
      await Promise.all([loadDetail(), loadClubs()]);
    } catch (err) {
      setError(err);
    }
  }

  async function toggleRole(membership) {
    const nextRole = membership.role === "admin" ? "member" : "admin";
    try {
      await api(`/api/admin/clubs/${selectedId}/members/${membership.accountId}/role`, { method: "POST", body: { role: nextRole } });
      await loadDetail();
    } catch (err) {
      setError(err);
    }
  }

  const selected = clubs?.find((club) => String(club.id) === selectedId);

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>社团管理</h2>
        {auth.isSuperAdmin ? (
          <button className="btn" onClick={() => setCreateOpen(true)}>新建社团</button>
        ) : null}
      </div>
      <ErrorBox error={error} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}

      {!clubs ? (
        <Spinner />
      ) : clubs.length === 0 ? (
        <Empty title={auth.isSuperAdmin ? "还没有社团，先新建一个" : "你还没有管理的社团"} />
      ) : (
        <>
          <div className="chip-row">
            {clubs.map((club) => (
              <button key={club.id} className={`chip ${String(club.id) === selectedId ? "active" : ""}`} onClick={() => setSelectedId(String(club.id))}>
                {club.name}
                {club.status === "inactive" ? "（停用）" : ""}
              </button>
            ))}
          </div>

          {selected ? (
            <div className="grid-2">
              <div className="card">
                <div className="row between">
                  <div className="card-title" style={{ marginBottom: 0 }}>{selected.name}</div>
                  {auth.isSuperAdmin ? (
                    <button className="btn btn-small btn-secondary" onClick={() => setEditClub({ ...selected })}>编辑社团</button>
                  ) : null}
                </div>
                <p className="muted">{selected.description || "没有简介"}</p>

                <div className="card-title" style={{ fontSize: 15 }}>待处理入社申请</div>
                {requests.length === 0 ? (
                  <div className="muted">没有待处理申请。</div>
                ) : (
                  <div className="list">
                    {requests.map((request) => (
                      <div key={request.id} className="list-item">
                        <div className="list-main">
                          <div className="list-title">{request.name}</div>
                          <div className="list-sub">{request.studentId} · {request.className}</div>
                        </div>
                        <div className="actions">
                          <button className="btn btn-small" onClick={() => reviewRequest(request.id, "approve")}>通过</button>
                          <button className="btn btn-small btn-secondary" onClick={() => reviewRequest(request.id, "reject")}>拒绝</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card">
                <div className="card-title">成员列表（{members.length}）</div>
                <div className="list">
                  {members.map((member) => (
                    <div key={member.accountId} className="list-item">
                      <div className="list-main">
                        <div className="list-title">
                          {member.name} {member.role === "admin" ? <Badge tone="role">管理员</Badge> : null}
                        </div>
                        <div className="list-sub">{member.studentId} · {member.className}</div>
                      </div>
                      {auth.isSuperAdmin ? (
                        <button className="btn btn-small btn-secondary" onClick={() => toggleRole(member)}>
                          {member.role === "admin" ? "撤销管理员" : "设为管理员"}
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </>
      )}

      <Modal open={createOpen} title="新建社团" onClose={() => setCreateOpen(false)}>
        <form onSubmit={createClub}>
          <div className="field">
            <label>社团名称</label>
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </div>
          <div className="field">
            <label>简介</label>
            <textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>取消</button>
            <button className="btn">创建</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editClub)} title="编辑社团" onClose={() => setEditClub(null)}>
        {editClub ? (
          <form onSubmit={saveEdit}>
            <div className="field">
              <label>社团名称</label>
              <input value={editClub.name} onChange={(event) => setEditClub({ ...editClub, name: event.target.value })} required />
            </div>
            <div className="field">
              <label>简介</label>
              <textarea value={editClub.description} onChange={(event) => setEditClub({ ...editClub, description: event.target.value })} />
            </div>
            <div className="field">
              <label>状态</label>
              <select value={editClub.status} onChange={(event) => setEditClub({ ...editClub, status: event.target.value })}>
                <option value="active">正常开放</option>
                <option value="inactive">停用</option>
              </select>
            </div>
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-secondary" onClick={() => setEditClub(null)}>取消</button>
              <button className="btn">保存</button>
            </div>
          </form>
        ) : null}
      </Modal>
    </div>
  );
}
