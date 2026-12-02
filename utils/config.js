const ENVIRONMENTS = [
  {
    key: "formal",
    name: "正式数据",
    baseUrl: "http://127.0.0.1:8787",
    description: "正式账号与正式活动"
  },
  {
    key: "demo",
    name: "演示数据",
    baseUrl: "http://127.0.0.1:8788",
    description: "演示账号与演示活动，可放心操作"
  }
];

const ENV_KEY = "apiEnvironment";
const CUSTOM_BASE_KEY = "customApiBase";

function getEnvironmentKey() {
  const key = wx.getStorageSync(ENV_KEY);
  return ENVIRONMENTS.some((item) => item.key === key) ? key : ENVIRONMENTS[0].key;
}

function setEnvironmentKey(key) {
  if (!ENVIRONMENTS.some((item) => item.key === key)) return false;
  wx.setStorageSync(ENV_KEY, key);
  return true;
}

function getEnvironment() {
  const key = getEnvironmentKey();
  return ENVIRONMENTS.find((item) => item.key === key);
}

function getCustomBase() {
  return String(wx.getStorageSync(CUSTOM_BASE_KEY) || "").trim();
}

function setCustomBase(value) {
  const normalized = String(value || "").trim().replace(/\/+$/, "");
  if (normalized) wx.setStorageSync(CUSTOM_BASE_KEY, normalized);
  else wx.removeStorageSync(CUSTOM_BASE_KEY);
}

function getApiBase() {
  return getCustomBase() || getEnvironment().baseUrl;
}

module.exports = {
  ENVIRONMENTS,
  ENV_KEY,
  CUSTOM_BASE_KEY,
  getEnvironmentKey,
  setEnvironmentKey,
  getEnvironment,
  getCustomBase,
  setCustomBase,
  getApiBase
};
