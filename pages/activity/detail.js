const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    activityId: "",
    activity: null,
    loading: true,
    error: "",
    notice: "",
    busy: "",
    leaveOpen: false,
    leaveReason: "",
    templateId: "",
    wechatConfigured: false
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.id || "") });
    this.load();
    this.loadConfig();
  },

  onPullDownRefresh() {
    this.load();
  },

  async load() {
    if (!this.data.activityId) {
      this.setData({ loading: false, error: "活动编号缺失" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      const activity = await request(`/api/activities/${this.data.activityId}`);
      const badge = util.phaseLabel(activity);
      activity.badgeTone = badge.tone;
      activity.badgeText = badge.text;
      activity.startTimeText = util.formatDateTime(activity.startTime);
      activity.endTimeText = util.formatDateTime(activity.endTime);
      activity.deadlineText = util.formatDateTime(activity.registrationDeadline);
      activity.signupLabel = activity.my.signup ? util.SIGNUP_LABELS[activity.my.signup.status] : "未报名";
      activity.leaveLabel = activity.my.leave ? util.LEAVE_LABELS[activity.my.leave.status] : "没有请假";
      activity.signTimeText = activity.my.signTime ? util.formatDateTime(activity.my.signTime) : "";
      activity.capacityText = `${activity.approvedSignupCount} / ${activity.maxParticipants} 人`;
      const leaveApproved = Boolean(activity.my.leave && activity.my.leave.status === "approved");
      activity.canShowCode = activity.phase === "ongoing" && Boolean(activity.my.signup) && activity.my.signup.status === "approved" && !leaveApproved;
      activity.canScan = Boolean(activity.permissions.isCheckinStaff) && activity.phase === "ongoing";
      activity.canUploadArchive = Boolean(activity.permissions.canUploadArchive);
      activity.showArchive = ["ended", "finished", "archived"].includes(activity.phase);
      wx.setNavigationBarTitle({ title: activity.title });
      this.setData({ activity, loading: false });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "活动加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  async loadConfig() {
    try {
      const data = await request("/api/miniapp/config");
      this.setData({
        templateId: data.subscribeTemplateId || "",
        wechatConfigured: Boolean(data.wechatConfigured && data.subscribeTemplateId)
      });
    } catch (error) {
      // 配置获取失败不影响活动详情，订阅时再提示
    }
  },

  async run(action, path, options, successText) {
    this.setData({ busy: action, error: "", notice: "" });
    try {
      await request(path, options);
      if (successText) this.setData({ notice: successText });
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "操作失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  onSignupTap() {
    this.run(
      "signup",
      `/api/activities/${this.data.activityId}/signup`,
      { method: "POST" },
      this.data.activity.needApproval ? "报名已提交，请等待管理员审核" : "报名成功"
    );
  },

  onLeaveOpen() {
    this.setData({ leaveOpen: true, error: "" });
  },

  onLeaveClose() {
    this.setData({ leaveOpen: false });
  },

  onLeaveInput(event) {
    this.setData({ leaveReason: event.detail.value });
  },

  async onLeaveSubmit() {
    const reason = this.data.leaveReason.trim();
    if (!reason) {
      this.setData({ error: "请填写请假事由" });
      return;
    }
    if (reason.length > 500) {
      this.setData({ error: "请假事由不能超过 500 个字符" });
      return;
    }
    this.setData({ leaveOpen: false });
    await this.run(
      "leave",
      `/api/activities/${this.data.activityId}/leave`,
      { method: "POST", data: { reason } },
      "请假已提交，请等待管理员审核"
    );
    this.setData({ leaveReason: "" });
  },

  async onSubscribeTap() {
    if (!this.data.wechatConfigured) {
      wx.showToast({
        title: "管理员还没有配置微信订阅消息，暂不能在微信里收到提醒",
        icon: "none",
        duration: 2500
      });
      return;
    }
    const templateId = this.data.templateId;
    this.setData({ busy: "subscribe", error: "", notice: "" });
    try {
      const result = await new Promise((resolve, reject) => {
        wx.requestSubscribeMessage({
          tmplIds: [templateId],
          success: resolve,
          fail: reject
        });
      });
      const accepted = result[templateId] === "accept";
      await request(`/api/activities/${this.data.activityId}/subscribe`, {
        method: "POST",
        data: { subscribed: accepted }
      });
      this.setData({ notice: accepted ? "已同意提醒，活动开始前会通知你" : "已取消提醒" });
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "订阅提醒失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  onUnsubscribeTap() {
    this.run(
      "unsubscribe",
      `/api/activities/${this.data.activityId}/subscribe`,
      { method: "POST", data: { subscribed: false } },
      "已取消提醒"
    );
  },

  onCodeTap() {
    wx.navigateTo({ url: `/pages/checkin/code?id=${this.data.activityId}` });
  },

  onScanTap() {
    wx.navigateTo({ url: `/pages/checkin/scan?id=${this.data.activityId}` });
  },

  onManageTap() {
    wx.navigateTo({ url: `/pages/admin/activity/edit?id=${this.data.activityId}` });
  },

  onArchiveTap() {
    wx.navigateTo({ url: `/pages/archives/detail?activityId=${this.data.activityId}` });
  },

  onArchiveEditTap() {
    wx.navigateTo({ url: `/pages/admin/archives/edit?activityId=${this.data.activityId}` });
  },

  onLeaveStop() {},

  onRetry() {
    this.load();
  }
});
