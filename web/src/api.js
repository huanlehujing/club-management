export class ApiFailure extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function api(path, { method = "GET", body, form } = {}) {
  const options = { method, credentials: "same-origin", headers: {} };
  if (form) {
    options.body = form;
  } else if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  const response = await fetch(path, options);
  if (response.status === 401 && !path.startsWith("/api/auth/login")) {
    window.dispatchEvent(new Event("auth:expired"));
  }
  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiFailure("BAD_RESPONSE", "服务器返回格式异常", response.status);
  }
  if (!data.ok) throw new ApiFailure(data.code ?? "UNKNOWN", data.message ?? "请求失败", response.status);
  return data.data;
}
