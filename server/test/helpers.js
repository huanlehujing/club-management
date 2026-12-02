import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "../src/config.js";
import { openDatabase } from "../src/db.js";
import { createApp } from "../src/app.js";
import { seedPrompts } from "../src/ai/prompts.js";

const tmpRoot = path.join(import.meta.dirname, "tmp");

export async function startTestServer() {
  fs.mkdirSync(tmpRoot, { recursive: true });
  const dir = fs.mkdtempSync(path.join(tmpRoot, "t-"));
  const config = loadConfig({
    dataDir: path.join(dir, "data"),
    uploadsDir: path.join(dir, "uploads"),
    backupsDir: path.join(dir, "backups"),
    masterKey: "test-master-key-0123456789abcdefghijklmnop",
    checkinKey: "test-checkin-key-0123456789abcdefghijklmnop",
    skipSecretCheck: true,
    schedulerEnabled: false,
    port: 0
  });
  const db = openDatabase(config);
  seedPrompts(db);
  const app = createApp({ db, config });
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, () => resolve(instance));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    db,
    config,
    dir,
    base,
    stop: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          fs.rmSync(dir, { recursive: true, force: true });
          resolve();
        });
      })
  };
}

export function makeClient(base) {
  const state = { cookie: null, token: null };

  async function request(method, urlPath, { json, form } = {}) {
    const headers = {};
    if (state.token) headers.Authorization = `Bearer ${state.token}`;
    if (state.cookie) headers.Cookie = state.cookie;
    let body;
    if (form) {
      body = form;
    } else if (json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(json);
    }
    const response = await fetch(`${base}${urlPath}`, { method, headers, body });
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    if (setCookies.length) {
      state.cookie = setCookies.map((cookie) => cookie.split(";")[0]).join("; ");
    }
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      return { status: response.status, binary: Buffer.from(await response.arrayBuffer()), headers: response.headers };
    }
    const data = await response.json();
    return { status: response.status, ...data };
  }

  return {
    state,
    request,
    get: (urlPath) => request("GET", urlPath),
    post: (urlPath, json) => request("POST", urlPath, { json }),
    put: (urlPath, json) => request("PUT", urlPath, { json }),
    patch: (urlPath, json) => request("PATCH", urlPath, { json }),
    del: (urlPath) => request("DELETE", urlPath),
    send: (urlPath, form, method = "POST") => request(method, urlPath, { form })
  };
}

export async function loginAs(base, studentId, password) {
  const client = makeClient(base);
  const result = await client.post("/api/auth/login", { studentId, password });
  if (!result.ok) throw new Error(`登录失败：${JSON.stringify(result)}`);
  return client;
}
