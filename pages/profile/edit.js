const { request, getToken, setSession, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    name: "",
    studentId: "",
    className: "",
    error: "",
    busy: false
  },

  onLoad() {
    if (!ensureLogin()) return;
    this.load();
  },

  async load() {
    try {
      const data = await request("/api/auth/me");
      const account = data.account;
      this.setData({
        name: account.name || "",
        studentId: account.studentId || "",
        className: account.className || ""
      });
    } catch (error) {
      this.setData({ error: error.message || "资料加载失败" });
    }
  },

  onNameInput(event) {
    this.setData({ name: event.detail.value });
  },

  onStudentIdInput(event) {
    this.setData({ studentId: event.detail.value });
  },

  onClassInput(event) {
    this.setData({ className: event.detail.value });
  },

  async onSubmit() {
    const name = this.data.name.trim();
    const studentId = this.data.studentId.trim();
    const className = this.data.className.trim();
    if (!name || !studentId || !className) {
      this.setData({ error: "姓名、学号和班级都要填写" });
      return;
    }
    if (name.length > 24 || studentId.length > 32 || className.length > 40) {
      this.setData({ error: "内容过长，请检查姓名、学号或班级长度" });
      return;
    }
    this.setData({ busy: true, error: "" });
    try {
      const data = await request("/api/profile", {
        method: "PUT",
        data: { name, studentId, className }
      });
      if (data.account) setSession(getToken(), data.account);
      util.showSuccess("资料已保存");
      setTimeout(() => wx.navigateBack(), 600);
    } catch (error) {
      this.setData({ error: error.message || "保存失败", busy: false });
    }
  }
});
