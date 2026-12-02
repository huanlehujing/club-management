import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { api } from "../api.js";

export default function CheckinScan() {
  const { id } = useParams();
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const lastCodeRef = useRef({ text: "", at: 0 });
  const busyRef = useRef(false);
  const [cameraError, setCameraError] = useState("");
  const [result, setResult] = useState(null);
  const [manual, setManual] = useState("");

  async function submitCode(text) {
    const value = String(text ?? "").trim();
    if (!value || busyRef.current) return;
    busyRef.current = true;
    try {
      const data = await api(`/api/activities/${id}/checkin/verify`, { method: "POST", body: { code: value } });
      setResult({ ok: true, text: `${data.target.name}（${data.target.className}）签到成功` });
    } catch (err) {
      setResult({ ok: false, text: err.message });
    } finally {
      busyRef.current = false;
    }
  }

  useEffect(() => {
    const reader = new BrowserMultiFormatReader();
    let active = true;
    reader
      .decodeFromVideoDevice(undefined, videoRef.current, (decodeResult) => {
        if (!active || !decodeResult) return;
        const text = decodeResult.getText();
        const now = Date.now();
        if (lastCodeRef.current.text === text && now - lastCodeRef.current.at < 3000) return;
        lastCodeRef.current = { text, at: now };
        submitCode(text);
      })
      .then((controls) => {
        controlsRef.current = controls;
      })
      .catch((error) => {
        setCameraError(error?.message ?? "无法打开摄像头");
      });
    return () => {
      active = false;
      controlsRef.current?.stop();
    };
  }, [id]);

  return (
    <div className="scan-shell">
      <div className="row between" style={{ marginBottom: 12 }}>
        <div style={{ fontWeight: 800 }}>扫码签到</div>
        <Link to={`/activities/${id}`} style={{ color: "#cfe6d6" }}>返回活动</Link>
      </div>
      <video ref={videoRef} muted playsInline />
      {cameraError ? <div className="notice notice-warning" style={{ marginTop: 12 }}>摄像头不可用：{cameraError}。可以使用下方的备用输入。</div> : null}
      {result ? (
        <div className={`scan-result ${result.ok ? "ok" : "fail"}`}>
          {result.ok ? "✓ " : "✕ "}
          {result.text}
        </div>
      ) : (
        <p className="muted" style={{ color: "#9fb8a8" }}>把镜头对准成员的签到码</p>
      )}
      <div style={{ marginTop: 18 }}>
        <div className="muted" style={{ color: "#9fb8a8", marginBottom: 6 }}>设备没有摄像头时，可以粘贴签到码内容</div>
        <div className="chat-input-row">
          <input value={manual} onChange={(event) => setManual(event.target.value)} placeholder="club1.……" />
          <button
            className="btn"
            onClick={async () => {
              await submitCode(manual);
              setManual("");
            }}
          >
            确认
          </button>
        </div>
      </div>
    </div>
  );
}
