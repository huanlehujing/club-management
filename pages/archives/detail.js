const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    activityId: "",
    archive: null,
    photoPaths: [],
    loading: true,
    error: ""
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.activityId || "") });
    this.load();
  },

  async load() {
    if (!this.data.activityId) {
      this.setData({ loading: false, error: "活动编号缺失" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      const data = await request(`/api/archives/${this.data.activityId}`);
      data.startTimeText = util.formatDateTime(data.startTime);
      data.updatedText = util.formatDateTime(data.updatedAt);
      wx.setNavigationBarTitle({ title: data.title });
      this.setData({ archive: data, loading: false });
      await this.loadPhotos(data.photos || []);
    } catch (error) {
      this.setData({ loading: false, error: error.message || "回顾加载失败" });
    }
  },

  async loadPhotos(photos) {
    const paths = [];
    for (let index = 0; index < photos.length; index += 1) {
      try {
        const path = await util.loadAuthenticatedImage(photos[index].fileId);
        paths.push(path);
        this.setData({ photoPaths: paths.slice() });
      } catch (error) {
        // 单张照片失败时继续加载其余照片
      }
    }
  },

  onPreview(event) {
    const index = Number(event.currentTarget.dataset.index);
    if (!this.data.photoPaths.length) return;
    wx.previewImage({
      current: this.data.photoPaths[index],
      urls: this.data.photoPaths
    });
  },

  onRetry() {
    this.load();
  }
});
