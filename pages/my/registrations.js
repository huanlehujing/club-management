const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

const SIGNUP_LABELS = util.SIGNUP_LABELS;
const LEAVE_LABELS = util.LEAVE_LABELS;

Page({
  data: {
    items: [],
    loading: true,
    error: ""
  },

  onLoad() {
    if (!ensureLogin()) return;
    this.load();
  },

  onPullDownRefresh() {
    this.load();
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const data = await request("/api/my/registrations");
      const items = data.items.map((item) => ({
        ...item,
        typeText: item.type === "signup" ? "报名" : "请假",
        statusText: item.type === "signup"
          ? (SIGNUP_LABELS[item.status] || item.status)
          : (LEAVE_LABELS[item.status] || item.status),
        submitText: util.formatDateTime(item.submitTime),
        startTimeText: util.formatDateTime(item.activity.startTime)
      }));
      this.setData({ items, loading: false });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onActivityTap(event) {
    wx.navigateTo({ url: `/pages/activity/detail?id=${event.currentTarget.dataset.id}` });
  },

  onRetry() {
    this.load();
  }
});
