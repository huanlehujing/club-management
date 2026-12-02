const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    clubs: [],
    loading: true,
    error: "",
    keyword: "",
    searchValue: ""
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
      const path = this.data.keyword ? `/api/clubs?keyword=${encodeURIComponent(this.data.keyword)}` : "/api/clubs";
      const data = await request(path);
      const clubs = data.items.map((club) => ({
        ...club,
        statusText: club.status === "active" ? "招新中" : "暂停招新"
      }));
      this.setData({ clubs, loading: false });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "社团列表加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  onSearchInput(event) {
    const value = event.detail.value;
    this.setData({ searchValue: value });
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.setData({ keyword: value.trim() });
      this.load();
    }, 300);
  },

  onSearchClear() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.setData({ keyword: "", searchValue: "" });
    this.load();
  },

  onClubTap(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/clubs/detail?id=${id}` });
  },

  onJoinTap(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/clubs/detail?id=${id}&join=1` });
  },

  onRetry() {
    this.load();
  }
});
