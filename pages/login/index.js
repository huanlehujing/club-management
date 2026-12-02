const { request, getToken, setSession, getAccount } = require("../../utils/api.js");
const config = require("../../utils/config.js");
const util = require("../../utils/util.js");

Page({
  data: {
    studentId: "",
    password: "",
    error: "",
    busy: false,
    envName: config.getEnvironment().name,
    envNames: config.ENVIRONMENTS.map((item) => item.name),
    envIndex: 0,
    accountPreview: ""
  },

  onLoad() {
    const current = config.getEnvironmentKey();
    this.setData({
      envIndex: config.ENVIRONMENTS.findIndex((item) => item.key === current),
      envName: config.getEnvironment().name
    });
    if (!getToken()) return;
    request("/api/auth/me", { skipAuthRedirect: true })
      .then((data) => {
        if (data.account && data.account.mustChangePassword) {
          wx.reLaunch({ url: "/pages/change-password/index" });
          return;
        }
        if (data.account) setSession(getToken(), data.account);
        wx.reLaunch({ url: "/pages/activities/index" });
      })
      .catch(() => {
        // 令牌失效时留在登录页，允许重新输入
      });
  },

  onStudentIdInput(event) {
    this.setData({ studentId: event.detail.value });
  },

  onPasswordInput(event) {
    this.setData({ password: event.detail.value });
  },

  onEnvChange(event) {
    const index = Number(event.detail.value);
    const target = config.ENVIRONMENTS[index];
    if (!target) return;
    if (target.key === config.getEnvironmentKey()) return;
    config.setEnvironmentKey(target.key);
    this.setData({ envIndex: index, envName: target.name, error: "", accountPreview: "" });
    wx.showToast({ title: `已切换到${target.name}`, icon: "none" });
  },

  async onLoginTap() {
    const studentId = this.data.studentId.trim();
    const password = this.data.password;
    if (!studentId || !password) {
      this.setData({ error: "请填写学号和密码" });
      return;
    }
    this.setData({ busy: true, error: "" });
    try {
      let wxCode = "";
      try {
        const result = await new Promise((resolve, reject) => {
          wx.login({ success: resolve, fail: reject });
        });
        wxCode = result.code || "";
      } catch (err) {
        wxCode = "";
      }
      let data;
      try {
        data = await request("/api/auth/login", {
          method: "POST",
          data: wxCode ? { studentId, password, wxCode } : { studentId, password },
          skipAuthRedirect: true
        });
      } catch (error) {
        if (error.code !== "WECHAT_NOT_CONFIGURED" || !wxCode) throw error;
        // 微信参数未配置时退回学号密码登录，不阻断登录流程
        data = await request("/api/auth/login", {
          method: "POST",
          data: { studentId, password },
          skipAuthRedirect: true
        });
      }
      setSession(data.token, data.account);
      if (data.mustChangePassword) {
        wx.reLaunch({ url: "/pages/change-password/index" });
        return;
      }
      wx.reLaunch({ url: "/pages/activities/index" });
    } catch (error) {
      this.setData({ error: error.message || "登录失败", busy: false });
    }
  }
});
