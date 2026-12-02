const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    activityId: "",
    qrPath: "",
    expiresAt: 0,
    remaining: 0,
    activityTitle: "",
    checkedIn: false,
    error: "",
    loading: true
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.id || "") });
    this.load();
  },

  onUnload() {
    this.stopTimer();
  },

  onHide() {
    this.stopTimer();
  },

  onShow() {
    if (this.data.activityId && this.data.expiresAt) this.startTimer();
  },

  stopTimer() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  },

  startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((this.data.expiresAt - Date.now()) / 1000));
      this.setData({ remaining });
      if (remaining <= 2 && !this.refreshing) this.load();
    }, 1000);
  },

  async load() {
    if (!this.data.activityId || this.refreshing) return;
    this.refreshing = true;
    this.setData({ error: "" });
    try {
      const [codeData, statusData] = await Promise.all([
        request(`/api/activities/${this.data.activityId}/checkin-code`),
        request(`/api/activities/${this.data.activityId}/checkin/status`)
      ]);
      const qrPath = util.dataUrlToTempFile(codeData.qrDataUrl, "checkin");
      if (!qrPath) throw { code: "QR_FAILED", message: "签到码图片生成失败，请重试" };
      this.setData({
        qrPath,
        expiresAt: codeData.expiresAt,
        remaining: Math.max(0, Math.ceil((codeData.expiresAt - Date.now()) / 1000)),
        activityTitle: codeData.activityTitle || "",
        checkedIn: Boolean(statusData.checkedIn),
        loading: false
      });
      wx.setNavigationBarTitle({ title: codeData.activityTitle || "签到码" });
      this.startTimer();
    } catch (error) {
      this.setData({ loading: false, error: error.message || "签到码获取失败" });
    } finally {
      this.refreshing = false;
    }
  },

  onRefreshTap() {
    this.load();
  },

  onBackTap() {
    wx.navigateBack();
  }
});
