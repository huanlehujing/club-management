const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    clubId: "",
    club: null,
    myRole: null,
    activities: [],
    loading: true,
    error: "",
    busy: false,
    roleText: ""
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ clubId: String(options.id || "") });
    this.load();
  },

  onPullDownRefresh() {
    this.load();
  },

  async load() {
    if (!this.data.clubId) {
      this.setData({ loading: false, error: "社团编号缺失" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      const data = await request(`/api/clubs/${this.data.clubId}`);
      const roleText = data.myRole === "admin" ? "社团管理员" : data.myRole === "member" ? "社团成员" : "尚未加入";
      const activities = (data.activities || []).map((item) => ({
        ...item,
        startTimeText: util.formatDateTime(item.startTime)
      }));
      this.setData({
        club: data.club,
        myRole: data.myRole,
        roleText,
        activities,
        loading: false
      });
      wx.setNavigationBarTitle({ title: data.club.name });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "社团详情加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  async onJoinTap() {
    if (this.data.busy) return;
    if (this.data.myRole) {
      wx.showToast({ title: "你已在这个社团", icon: "none" });
      return;
    }
    this.setData({ busy: true });
    try {
      await request(`/api/clubs/${this.data.clubId}/join`, { method: "POST" });
      util.showSuccess("申请已提交");
      await this.load();
    } catch (error) {
      util.showError(error);
    } finally {
      this.setData({ busy: false });
    }
  },

  onActivityTap(event) {
    wx.navigateTo({ url: `/pages/activity/detail?id=${event.currentTarget.dataset.id}` });
  },

  onRetry() {
    this.load();
  }
});
