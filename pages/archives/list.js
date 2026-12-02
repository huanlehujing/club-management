const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    items: [],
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
      const path = this.data.keyword ? `/api/archives?keyword=${encodeURIComponent(this.data.keyword)}` : "/api/archives";
      const data = await request(path);
      const items = data.items.map((item) => ({
        ...item,
        startTimeText: util.formatDateTime(item.startTime),
        updatedText: util.formatDateTime(item.updatedAt),
        coverPath: ""
      }));
      this.setData({ items, loading: false });
      this.loadCovers(items);
    } catch (error) {
      this.setData({ loading: false, error: error.message || "回顾列表加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  async loadCovers(items) {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item.coverFileId) continue;
      try {
        const coverPath = await util.loadAuthenticatedImage(item.coverFileId);
        this.setData({ [`items[${index}].coverPath`]: coverPath });
      } catch (error) {
        // 单张封面失败不影响列表
      }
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

  onItemTap(event) {
    wx.navigateTo({ url: `/pages/archives/detail?activityId=${event.currentTarget.dataset.id}` });
  },

  onRetry() {
    this.load();
  }
});
