export function Spinner({ label = "加载中……" }) {
  return (
    <div className="spinner-wrap">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="notice notice-error row between">
      <span>{error.message ?? String(error)}</span>
      {onRetry ? (
        <button className="btn btn-small btn-secondary" onClick={onRetry}>
          重试
        </button>
      ) : null}
    </div>
  );
}

export function SuccessBox({ text }) {
  if (!text) return null;
  return <div className="notice notice-success">{text}</div>;
}

export function InfoBox({ children }) {
  if (!children) return null;
  return <div className="notice notice-info">{children}</div>;
}

export function Empty({ title = "暂时没有内容", hint, action }) {
  return (
    <div className="empty">
      <div className="empty-title">{title}</div>
      {hint ? <div>{hint}</div> : null}
      {action ? <div style={{ marginTop: 14 }}>{action}</div> : null}
    </div>
  );
}

export function Badge({ tone = "open", children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Modal({ open, title, onClose, children, footer }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h3>{title}</h3>
        {children}
        {footer ? <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}>{footer}</div> : null}
      </div>
    </div>
  );
}

export function StatusBadge({ status, labels }) {
  const toneMap = {
    approved: "approved",
    pending: "pending",
    waitlisted: "waitlisted",
    rejected: "rejected",
    open: "pending",
    seen: "waitlisted",
    resolved: "approved"
  };
  return <Badge tone={toneMap[status] ?? "closed"}>{labels?.[status] ?? status}</Badge>;
}
