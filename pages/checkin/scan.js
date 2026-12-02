const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    activityId: "",
    activityTitle: "",
    manualCode: "",
    error: "",
    notice: "",
    busy: false,
    recent: []
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.id || "") });
    this.loadActivity();
  },

  async loadActivity() {
    try {
      const data = await request(`/api/activities/${this.data.activityId}`);
      this.setData({ activityTitle: data.title });
      wx.setNavigationBarTitle({ title: "扫码签到" });
    } catch (error) {
      this.setData({ error: error.message || "活动信息加载失败" });
    }
  },

  onScanTap() {
    if (this.data.busy) return;
    wx.scanCode({
      onlyFromCamera: true,
      scanType: ["qrCode"],
      success: (res) => this.verify(res.result),
      fail: () => {
        this.setData({ error: "没有读取到二维码，也可以手动输入签到码" });
      }
    });
  },

  onManualInput(event) {
    this.setData({ manualCode: event.detail.value });
  },

  onManualSubmit() {
    const code = util.extractCheckinCode(this.data.manualCode);
    if (!code) {
      this.setData({ error: "请先粘贴或输入签到码" });
      return;
    }
    this.verify(code);
  },

  async verify(code) {
    if (this.data.busy) return;
    this.setData({ busy: true, error: "", notice: "" });
    try {
      const data = await request(`/api/activities/${this.data.activityId}/checkin/verify`, {
        method: "POST",
        data: { code }
      });
      const item = {
        name: data.target.name,
        studentId: data.target.studentId,
        timeText: util.formatDateTime(data.signTime)
      };
      this.setData({
        recent: [item].concat(this.data.recent).slice(0, 8),
        notice: `${item.name} 签到成功`,
        manualCode: ""
      });
      wx.vibrateShort({ type: "medium" });
    } catch (error) {
      this.setData({ error: error.message || "签到失败" });
    } finally {
      this.setData({ busy: false });
    }
  },

  onClearTap() {
    this.setData({ manualCode: "", error: "", notice: "" });
  }
});
