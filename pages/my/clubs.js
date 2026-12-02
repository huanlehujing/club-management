const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

const REQUEST_LABELS = { pending: "等待审核", approved: "已通过", rejected: "未通过" };

Page({
  data: {
    activeTab: "clubs",
    memberships: [],
    requests: [],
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

  onTabTap(event) {
    this.setData({ activeTab: event.currentTarget.dataset.tab });
  },

  async load() {
    this.setData({ loading: true, error: "" });
    try {
      const [clubsData, requestsData] = await Promise.all([
        request("/api/my/memberships"),
        request("/api/my/join-requests")
      ]);
      const memberships = clubsData.items.map((item) => ({
        ...item,
        roleText: item.role === "admin" ? "社团管理员" : "普通成员"
      }));
      const requests = requestsData.items.map((item) => ({
        ...item,
        statusText: REQUEST_LABELS[item.status] || item.status,
        submitText: util.formatDateTime(item.submitTime)
      }));
      this.setData({ memberships, requests, loading: false });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onClubTap(event) {
    wx.navigateTo({ url: `/pages/clubs/detail?id=${event.currentTarget.dataset.id}` });
  },

  onClubsTap() {
    wx.switchTab({ url: "/pages/clubs/index" });
  },

  onRetry() {
    this.load();
  }
});
