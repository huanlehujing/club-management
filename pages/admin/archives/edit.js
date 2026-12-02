const { request, uploadFile, ensureLogin } = require("../../../utils/api.js");
const util = require("../../../utils/util.js");

Page({
  data: {
    activityId: "",
    title: "",
    summary: "",
    existingPhotos: [],
    newPhotos: [],
    error: "",
    notice: "",
    busy: false,
    canEdit: false
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.activityId || "") });
    this.load();
  },

  async load() {
    this.setData({ error: "" });
    try {
      const detail = await request(`/api/activities/${this.data.activityId}`);
      this.setData({
        title: detail.title,
        canEdit: Boolean(detail.permissions.canUploadArchive) && ["finished", "archived"].includes(detail.status)
      });
      wx.setNavigationBarTitle({ title: "上传活动回顾" });
      try {
        const archive = await request(`/api/archives/${this.data.activityId}`);
        const photos = archive.photos.map((item) => ({
          fileId: item.fileId,
          checked: true,
          path: ""
        }));
        this.setData({ summary: archive.summary || "", existingPhotos: photos });
        this.loadPreviews(photos);
      } catch (error) {
        if (error.code !== "NOT_FOUND") throw error;
        this.setData({ summary: "", existingPhotos: [] });
      }
    } catch (error) {
      this.setData({ error: error.message || "回顾信息加载失败" });
    }
  },

  async loadPreviews(photos) {
    for (let index = 0; index < photos.length; index += 1) {
      try {
        const path = await util.loadAuthenticatedImage(photos[index].fileId);
        const next = this.data.existingPhotos.slice();
        if (next[index]) {
          next[index] = { ...next[index], path };
          this.setData({ existingPhotos: next });
        }
      } catch (error) {
        // 单张预览失败不影响编辑
      }
    }
  },

  onSummaryInput(event) {
    this.setData({ summary: event.detail.value });
  },

  onChoosePhoto() {
    const remaining = 9 - this.data.newPhotos.length;
    if (remaining <= 0) {
      wx.showToast({ title: "每次最多新增 9 张照片", icon: "none" });
      return;
    }
    const total = this.data.existingPhotos.filter((item) => item.checked).length + this.data.newPhotos.length;
    if (total >= 30) {
      wx.showToast({ title: "每个活动最多保留 30 张照片", icon: "none" });
      return;
    }
    const pick = (callback) => {
      if (wx.chooseMedia) {
        wx.chooseMedia({
          count: remaining,
          mediaType: ["image"],
          sourceType: ["album", "camera"],
          success: callback,
          fail: () => {}
        });
      } else {
        wx.chooseImage({
          count: remaining,
          sizeType: ["compressed"],
          sourceType: ["album", "camera"],
          success: (res) => callback({ tempFiles: res.tempFilePaths.map((path) => ({ tempFilePath: path })) }),
          fail: () => {}
        });
      }
    };
    pick((res) => {
      const paths = (res.tempFiles || []).map((file) => file.tempFilePath || file.path);
      this.setData({ newPhotos: this.data.newPhotos.concat(paths) });
    });
  },

  onToggleKeep(event) {
    const index = Number(event.currentTarget.dataset.index);
    const photos = this.data.existingPhotos.map((item, i) => (
      i === index ? { ...item, checked: !item.checked } : item
    ));
    this.setData({ existingPhotos: photos });
  },

  onRemoveNew(event) {
    const index = Number(event.currentTarget.dataset.index);
    const photos = this.data.newPhotos.slice();
    photos.splice(index, 1);
    this.setData({ newPhotos: photos });
  },

  async onSave() {
    if (this.data.busy) return;
    if (!this.data.canEdit) {
      this.setData({ error: "活动未结束或你没有上传回顾的权限" });
      return;
    }
    const summary = this.data.summary.trim();
    if (!summary) {
      this.setData({ error: "请填写活动总结" });
      return;
    }
    if (summary.length > 5000) {
      this.setData({ error: "总结不能超过 5000 个字符" });
      return;
    }
    this.setData({ busy: true, error: "", notice: "" });
    try {
      const keepPhotoIds = this.data.existingPhotos.filter((item) => item.checked).map((item) => item.fileId);
      const path = `/api/archives/${this.data.activityId}`;
      if (!this.data.newPhotos.length) {
        await request(path, { method: "PUT", data: { summary, keepPhotoIds } });
      } else {
        for (let index = 0; index < this.data.newPhotos.length; index += 1) {
          const formData = { summary };
          if (index === 0) formData.keepPhotoIds = JSON.stringify(keepPhotoIds);
          await uploadFile(path, this.data.newPhotos[index], { formData });
        }
      }
      util.showSuccess("回顾已保存");
      this.setData({ newPhotos: [] });
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "保存回顾失败" });
    } finally {
      this.setData({ busy: false });
    }
  }
});
