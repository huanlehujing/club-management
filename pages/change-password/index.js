const { request, getToken, setSession, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
    error: "",
    busy: false
  },

  onLoad() {
    if (!ensureLogin()) return;
  },

  onCurrentInput(event) {
    this.setData({ currentPassword: event.detail.value });
  },

  onNewInput(event) {
    this.setData({ newPassword: event.detail.value });
  },

  onConfirmInput(event) {
    this.setData({ confirmPassword: event.detail.value });
  },

  async onSubmit() {
    const { currentPassword, newPassword, confirmPassword } = this.data;
    if (!currentPassword) {
      this.setData({ error: "请填写当前密码" });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 64) {
      this.setData({ error: "新密码长度为 8 至 64 个字符" });
      return;
    }
    if (newPassword !== confirmPassword) {
      this.setData({ error: "两次输入的新密码不一致" });
      return;
    }
    this.setData({ busy: true, error: "" });
    try {
      await request("/api/auth/change-password", {
        method: "POST",
        data: { currentPassword, newPassword }
      });
      const me = await request("/api/auth/me");
      if (me.account) setSession(getToken(), me.account);
      util.showSuccess("密码已修改");
      setTimeout(() => wx.reLaunch({ url: "/pages/activities/index" }), 600);
    } catch (error) {
      this.setData({ error: error.message || "修改密码失败", busy: false });
    }
  }
});
