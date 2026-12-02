const { request, setAccount, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    isSuperAdmin: false,
    adminClubs: [],
    activities: [],
    selectedClubId: "",
    clubNames: [],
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
      const [me, actData] = await Promise.all([
        request("/api/auth/me"),
        request("/api/activities?page=1&pageSize=100")
      ]);
      if (me.account) setAccount(me.account);
      const isSuperAdmin = Boolean(me.account && me.account.role === "super_admin");
      const adminClubs = (me.clubs || []).filter((club) => club.role === "admin");
      const adminClubIds = adminClubs.map((club) => String(club.id));
      const activities = actData.items
        .filter((item) => isSuperAdmin || adminClubIds.includes(String(item.hostClubIds[0])))
        .map((item) => ({
          ...item,
          startTimeText: util.formatDateTime(item.startTime),
          badge: util.phaseLabel(item)
        }));
      this.setData({
        isSuperAdmin,
        adminClubs,
        clubNames: adminClubs.map((club) => club.name),
        activities,
        loading: false
      });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "管理信息加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onNavigate(event) {
    wx.navigateTo({ url: event.currentTarget.dataset.url });
  },

  onActivityAction(event) {
    const { url } = event.currentTarget.dataset;
    wx.navigateTo({ url });
  },

  onRequestsTap(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/admin/membership-requests?clubId=${id}` });
  },

  onRetry() {
    this.load();
  }
});
