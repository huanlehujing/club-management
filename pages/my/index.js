const { request, getAccount, setAccount, clearSession, ensureLogin } = require("../../utils/api.js");
const config = require("../../utils/config.js");
const util = require("../../utils/util.js");

Page({
  data: {
    account: null,
    isAdmin: false,
    envName: "",
    envNames: config.ENVIRONMENTS.map((item) => item.name),
    envIndex: 0,
    customBase: "",
    customInput: ""
  },

  onShow() {
    if (!ensureLogin()) return;
    const current = config.getEnvironmentKey();
    this.setData({
      envName: config.getEnvironment().name,
      envIndex: config.ENVIRONMENTS.findIndex((item) => item.key === current),
      customBase: config.getCustomBase(),
      customInput: config.getCustomBase(),
      account: getAccount()
    });
    this.refreshAccount();
  },

  async refreshAccount() {
    try {
      const data = await request("/api/auth/me");
      if (data.account) setAccount(data.account);
      const clubs = data.clubs || [];
      const isAdmin = data.account && data.account.role === "super_admin";
      this.setData({
        account: data.account,
        isAdmin: Boolean(isAdmin || clubs.some((club) => club.role === "admin"))
      });
    } catch (error) {
      // 账号信息刷新失败时沿用本地缓存
    }
  },

  onNavigate(event) {
    wx.navigateTo({ url: event.currentTarget.dataset.url });
  },

  onEnvChange(event) {
    const index = Number(event.detail.value);
    const target = config.ENVIRONMENTS[index];
    if (!target || target.key === config.getEnvironmentKey()) return;
    util.confirm("切换数据环境", `切换到「${target.name}」后需要重新登录，确定继续吗？`).then((ok) => {
      if (!ok) return;
      config.setEnvironmentKey(target.key);
      wx.reLaunch({ url: "/pages/login/index" });
    });
  },

  onCustomInput(event) {
    this.setData({ customInput: event.detail.value });
  },

  onSaveCustom() {
    const value = this.data.customInput.trim();
    if (value && !/^https?:\/\//.test(value)) {
      wx.showToast({ title: "地址需以 http:// 或 https:// 开头", icon: "none" });
      return;
    }
    config.setCustomBase(value);
    this.setData({ customBase: value });
    wx.showToast({ title: value ? "自定义地址已保存" : "已恢复默认地址", icon: "none" });
  },

  async onLogout() {
    const ok = await util.confirm("退出登录", "确定退出当前账号吗？");
    if (!ok) return;
    try {
      await request("/api/auth/logout", { method: "POST" });
    } catch (error) {
      // 即使服务端退出失败，也清除本地登录态
    }
    clearSession();
    wx.reLaunch({ url: "/pages/login/index" });
  }
});
