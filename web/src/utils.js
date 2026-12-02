export function formatDateTime(ms) {
  if (!ms) return "";
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDate(ms) {
  if (!ms) return "";
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toLocalInput(ms) {
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(text) {
  return new Date(text).getTime();
}

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export const SIGNUP_LABELS = { approved: "报名成功", pending: "待审核", waitlisted: "排队中", rejected: "未通过" };
export const LEAVE_LABELS = { approved: "已同意", pending: "待审核", rejected: "未同意" };
export const ALERT_LEVEL_LABELS = { info: "提示", warning: "注意", critical: "严重" };

export function phaseBadge(activity) {
  const map = {
    published: { tone: "open", text: "报名中" },
    ongoing: { tone: "live", text: "进行中" },
    ended: { tone: "ended", text: "已结束" },
    finished: { tone: "ended", text: "已结束" },
    archived: { tone: "archived", text: "回顾已整理" }
  };
  const base = map[activity.phase] ?? { tone: "open", text: "已发布" };
  if (activity.phase === "published" && !activity.openForSignup) {
    if (activity.remaining === 0) return { tone: "full", text: "名额已满" };
    return { tone: "closed", text: "报名已截止" };
  }
  return base;
}

export function remainingText(activity) {
  if (["ended", "finished", "archived"].includes(activity.phase)) return "活动已结束";
  if (activity.openForSignup) return `剩余 ${activity.remaining} 个名额`;
  if (activity.remaining === 0) return "名额已满";
  return "报名已截止";
}
