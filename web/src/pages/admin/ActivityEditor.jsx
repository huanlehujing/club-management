import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../api.js";
import { useAuth } from "../../auth.jsx";
import { ErrorBox, Spinner } from "../../components.jsx";
import { formatDateTime, fromLocalInput, toLocalInput } from "../../utils.js";

function defaults() {
  const now = Date.now();
  return {
    title: "",
    content: "",
    location: "",
    startTime: toLocalInput(now + 24 * 3600 * 1000),
    endTime: toLocalInput(now + 26 * 3600 * 1000),
    registrationDeadline: toLocalInput(now + 12 * 3600 * 1000),
    maxParticipants: 30,
    needApproval: false,
    needReminder: true,
    hostClubIds: []
  };
}

export default function ActivityEditor() {
  const { id } = useParams();
  const isNew = !id;
  const auth = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(defaults);
  const [selectableClubs, setSelectableClubs] = useState(null);
  const [detail, setDetail] = useState(null);
  const [staffCandidates, setStaffCandidates] = useState([]);
  const [staffIds, setStaffIds] = useState([]);
  const [managerCandidates, setManagerCandidates] = useState([]);
  const [managerIds, setManagerIds] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const loadClubs = useCallback(async () => {
    const data = await api("/api/clubs");
    const mine = data.items.filter(
      (club) => club.status === "active" && (auth.isSuperAdmin || auth.adminClubs.some((item) => item.clubId === club.id))
    );
    setSelectableClubs(mine);
    return mine;
  }, [auth.isSuperAdmin, auth.adminClubs]);

  const loadDetail = useCallback(async () => {
    if (isNew) return;
    const data = await api(`/api/activities/${id}`);
    setDetail(data);
    setForm({
      title: data.title,
      content: data.content,
      location: data.location,
      startTime: toLocalInput(data.startTime),
      endTime: toLocalInput(data.endTime),
      registrationDeadline: toLocalInput(data.registrationDeadline),
      maxParticipants: data.maxParticipants,
      needApproval: data.needApproval,
      needReminder: data.needReminder,
      hostClubIds: data.hostClubIds
    });
    setStaffIds(data.checkinStaffIds);
    setManagerIds(data.archiveManagerIds);
    const registrations = await api(`/api/activities/${id}/registrations?type=signup&status=approved`);
    setStaffCandidates(registrations.items);
    const seen = new Map();
    for (const clubId of data.hostClubIds) {
      try {
        const members = await api(`/api/clubs/${clubId}/members`);
        for (const member of members.items) {
          if (!seen.has(member.accountId)) seen.set(member.accountId, member);
        }
      } catch {
        // 没有这个社团的管理权限时跳过，负责人候选只显示能看到的成员
      }
    }
    setManagerCandidates([...seen.values()]);
  }, [id, isNew]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const clubs = await loadClubs();
        if (!cancelled && isNew && clubs.length > 0) {
          setForm((current) => ({ ...current, hostClubIds: [clubs[0].id] }));
        }
        await loadDetail();
      } catch (err) {
        if (!cancelled) setError(err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadClubs, loadDetail, isNew]);

  const contentEditable = isNew || (detail && Date.now() <= detail.registrationDeadline);

  function toggleId(list, setList, value) {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  async function saveContent(event) {
    event.preventDefault();
    setBusy("content");
    setError(null);
    setNotice("");
    try {
      const payload = {
        title: form.title,
        content: form.content,
        location: form.location,
        startTime: fromLocalInput(form.startTime),
        endTime: fromLocalInput(form.endTime),
        registrationDeadline: fromLocalInput(form.registrationDeadline),
        needReminder: form.needReminder,
        hostClubIds: form.hostClubIds
      };
      if (isNew) {
        payload.maxParticipants = Number(form.maxParticipants);
        payload.needApproval = form.needApproval;
        const created = await api("/api/activities", { method: "POST", body: payload });
        navigate(`/admin/activities/${created.id}/edit`, { replace: true });
        return;
      }
      if (contentEditable) {
        await api(`/api/activities/${id}`, { method: "PATCH", body: payload });
      }
      setNotice("已保存");
      await loadDetail();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveStaff() {
    setBusy("staff");
    setError(null);
    try {
      await api(`/api/activities/${id}`, { method: "PATCH", body: { checkinStaffIds: staffIds } });
      setNotice("签到员已保存");
      await loadDetail();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function saveManagers() {
    setBusy("managers");
    setError(null);
    try {
      await api(`/api/activities/${id}`, { method: "PATCH", body: { archiveManagerIds: managerIds } });
      setNotice("回顾负责人已保存");
      await loadDetail();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function changeStatus(status) {
    setBusy(status);
    setError(null);
    try {
      await api(`/api/activities/${id}`, { method: "PATCH", body: { status } });
      setNotice(status === "finished" ? "已标记为结束" : "已标记为回顾已整理");
      await loadDetail();
    } catch (err) {
      setError(err);
    } finally {
      setBusy("");
    }
  }

  async function removeActivity() {
    if (!window.confirm("确定删除这个活动？删除前会先给订阅了提醒的用户发送取消通知。")) return;
    setBusy("delete");
    setError(null);
    try {
      await api(`/api/activities/${id}`, { method: "DELETE" });
      navigate("/admin/activities", { replace: true });
    } catch (err) {
      setError(err);
      setBusy("");
    }
  }

  if (!selectableClubs) {
    return (
      <div>
        <ErrorBox error={error} />
        <Spinner />
      </div>
    );
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 14 }}>
        <h2>{isNew ? "新建活动" : `编辑活动：${detail?.title ?? ""}`}</h2>
        <button className="btn btn-secondary btn-small" onClick={() => navigate("/admin/activities")}>返回列表</button>
      </div>
      <ErrorBox error={error} />
      {notice ? <div className="notice notice-success">{notice}</div> : null}
      {detail && !contentEditable ? <div className="notice notice-warning">报名已截止，活动内容已锁定，只能调整状态、签到员和回顾负责人。</div> : null}

      <form className="card" onSubmit={saveContent}>
        <div className="card-title">活动内容</div>
        <div className="field">
          <label>标题</label>
          <input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} disabled={!contentEditable} required />
        </div>
        <div className="field">
          <label>内容</label>
          <textarea rows={5} value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} disabled={!contentEditable} required />
        </div>
        <div className="field-row">
          <div className="field">
            <label>开始时间</label>
            <input type="datetime-local" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} disabled={!contentEditable} />
          </div>
          <div className="field">
            <label>结束时间</label>
            <input type="datetime-local" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} disabled={!contentEditable} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>地点</label>
            <input value={form.location} onChange={(event) => setForm({ ...form, location: event.target.value })} disabled={!contentEditable} required />
          </div>
          <div className="field">
            <label>报名截止时间</label>
            <input type="datetime-local" value={form.registrationDeadline} onChange={(event) => setForm({ ...form, registrationDeadline: event.target.value })} disabled={!contentEditable} />
          </div>
        </div>
        <div className="field-row">
          <div className="field">
            <label>人数上限（发布后不能修改）</label>
            <input type="number" min={1} max={10000} value={form.maxParticipants} onChange={(event) => setForm({ ...form, maxParticipants: event.target.value })} disabled={!isNew} />
          </div>
          <div className="field">
            <label>主办社团（第一个负责管理）</label>
            <div className="stack" style={{ gap: 6 }}>
              {selectableClubs.map((club) => (
                <label key={club.id} className="checkbox-field" style={{ marginBottom: 0 }}>
                  <input
                    type="checkbox"
                    checked={form.hostClubIds.includes(club.id)}
                    disabled={!contentEditable}
                    onChange={() => toggleId(form.hostClubIds, (list) => setForm({ ...form, hostClubIds: list }), club.id)}
                  />
                  {club.name}
                </label>
              ))}
            </div>
          </div>
        </div>
        <label className="checkbox-field">
          <input type="checkbox" checked={form.needReminder} onChange={(event) => setForm({ ...form, needReminder: event.target.checked })} disabled={!contentEditable} />
          开启活动提醒（开始前两小时）
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={form.needApproval} onChange={(event) => setForm({ ...form, needApproval: event.target.checked })} disabled={!isNew} />
          报名需要管理员审核
        </label>
        <div className="row">
          <button className="btn" disabled={busy === "content"}>{isNew ? "发布活动" : "保存内容"}</button>
        </div>
      </form>

      {!isNew ? (
        <>
          <div className="card">
            <div className="card-title">签到员（从报名成功的成员里选）</div>
            {staffCandidates.length === 0 ? (
              <div className="muted">还没有报名成功的成员。</div>
            ) : (
              <div className="grid-2">
                {staffCandidates.map((candidate) => (
                  <label key={candidate.accountId} className="checkbox-field" style={{ marginBottom: 0 }}>
                    <input
                      type="checkbox"
                      checked={staffIds.includes(candidate.accountId)}
                      onChange={() => toggleId(staffIds, setStaffIds, candidate.accountId)}
                    />
                    {candidate.name}（{candidate.studentId}，{candidate.className}）
                  </label>
                ))}
              </div>
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-small" onClick={saveStaff} disabled={busy === "staff"}>保存签到员</button>
            </div>
          </div>

          <div className="card">
            <div className="card-title">回顾负责人（从主办社团成员里选）</div>
            {managerCandidates.length === 0 ? (
              <div className="muted">看不到候选成员；检查你是否管理这些主办社团。</div>
            ) : (
              <div className="grid-2">
                {managerCandidates.map((candidate) => (
                  <label key={candidate.accountId} className="checkbox-field" style={{ marginBottom: 0 }}>
                    <input
                      type="checkbox"
                      checked={managerIds.includes(candidate.accountId)}
                      onChange={() => toggleId(managerIds, setManagerIds, candidate.accountId)}
                    />
                    {candidate.name}（{candidate.studentId}，{candidate.className}）
                  </label>
                ))}
              </div>
            )}
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn btn-small" onClick={saveManagers} disabled={busy === "managers"}>保存回顾负责人</button>
            </div>
          </div>

          <div className="card">
            <div className="card-title">状态与删除</div>
            <div className="muted" style={{ marginBottom: 10 }}>
              当前状态：{detail?.status}（结束时间 {formatDateTime(detail?.endTime)}）
            </div>
            <div className="row">
              {detail && Date.now() >= detail.endTime && detail.status !== "finished" && detail.status !== "archived" ? (
                <button type="button" className="btn" onClick={() => changeStatus("finished")} disabled={busy === "finished"}>标记已结束</button>
              ) : null}
              {detail?.status === "finished" ? (
                <button type="button" className="btn btn-secondary" onClick={() => changeStatus("archived")} disabled={busy === "archived"}>标记回顾已整理</button>
              ) : null}
              {detail && Date.now() < detail.startTime ? (
                <button type="button" className="btn btn-danger" onClick={removeActivity} disabled={busy === "delete"}>删除活动</button>
              ) : null}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
