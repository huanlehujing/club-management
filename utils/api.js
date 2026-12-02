const config = require("./config.js");

const CHANGE_PASSWORD_PAGE = "/pages/change-password/index";
const LOGIN_PAGE = "/pages/login/index";

function sessionKey(name) {
  return `${name}:${config.getEnvironmentKey()}`;
}

function getToken() {
  return wx.getStorageSync(sessionKey("sessionToken")) || "";
}

function getAccount() {
  return wx.getStorageSync(sessionKey("sessionAccount")) || null;
}

function setSession(token, account) {
  wx.setStorageSync(sessionKey("sessionToken"), token);
  wx.setStorageSync(sessionKey("sessionAccount"), account || null);
}

function setAccount(account) {
  wx.setStorageSync(sessionKey("sessionAccount"), account || null);
}

function clearSession() {
  wx.removeStorageSync(sessionKey("sessionToken"));
  wx.removeStorageSync(sessionKey("sessionAccount"));
}

function goToLogin() {
  clearSession();
  wx.reLaunch({ url: LOGIN_PAGE });
}

function handleBusinessError(error, options) {
  if (!error || !error.code) return false;
  if (options && options.skipAuthRedirect) return false;
  if (error.code === "UNAUTHORIZED") {
    goToLogin();
    return true;
  }
  if (error.code === "MUST_CHANGE_PASSWORD") {
    wx.reLaunch({ url: CHANGE_PASSWORD_PAGE });
    return true;
  }
  return false;
}

function parseBody(body, statusCode) {
  if (body && typeof body === "object" && "ok" in body) {
    if (body.ok === true) return body.data;
    const error = {
      code: body.code || "REQUEST_FAILED",
      message: body.message || `请求失败（${statusCode}）`
    };
    throw error;
  }
  throw { code: "BAD_RESPONSE", message: "服务器返回的内容格式不对" };
}

function request(path, { method = "GET", data, token, skipAuthRedirect = false } = {}) {
  const authToken = token === undefined ? getToken() : token;
  return new Promise((resolve, reject) => {
    wx.request({
      url: config.getApiBase() + path,
      method,
      data,
      header: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      success(res) {
        try {
          resolve(parseBody(res.data, res.statusCode));
        } catch (error) {
          if (handleBusinessError(error, { skipAuthRedirect })) {
            reject(error);
            return;
          }
          reject(error);
        }
      },
      fail(err) {
        reject({
          code: "NETWORK",
          message: "连接服务器失败，请确认后端已启动、地址配置正确"
        });
      }
    });
  });
}

function uploadFile(path, filePath, { name = "photos", formData = {}, skipAuthRedirect = false } = {}) {
  const token = getToken();
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: config.getApiBase() + path,
      filePath,
      name,
      formData,
      header: token ? { Authorization: `Bearer ${token}` } : {},
      success(res) {
        let body;
        try {
          body = typeof res.data === "string" ? JSON.parse(res.data) : res.data;
        } catch (err) {
          reject({ code: "BAD_RESPONSE", message: "服务器返回的上传结果格式不对" });
          return;
        }
        try {
          resolve(parseBody(body, res.statusCode));
        } catch (error) {
          handleBusinessError(error, { skipAuthRedirect });
          reject(error);
        }
      },
      fail() {
        reject({ code: "NETWORK", message: "照片上传失败，请检查网络后重试" });
      }
    });
  });
}

function ensureLogin() {
  if (getToken()) return true;
  wx.reLaunch({ url: LOGIN_PAGE });
  return false;
}

module.exports = {
  request,
  uploadFile,
  getToken,
  getAccount,
  setSession,
  setAccount,
  clearSession,
  ensureLogin,
  goToLogin,
  handleBusinessError,
  LOGIN_PAGE,
  CHANGE_PASSWORD_PAGE
};
