const { request, ensureLogin } = require("../../../utils/api.js");
const util = require("../../../utils/util.js");

const FILTERS = [
  { key: "pending", label: "待处理" },
  { key: "signup", label: "全部报名" },
  { key: "leave", label: "全部请假" },
  { key: "approved", label: "已通过" },
  { key: "waitlisted", label: "排队中" }
];

const STATUS_LABELS = {
  approved: "已通过",
  pending: "待审核",
  waitlisted: "排队中",
  rejected: "未通过"
};

Page({
  data: {
    activityId: "",
    title: "",
    filters: FILTERS,
    filter: "pending",
    items: [],
    loading: true,
    error: "",
    busy: ""
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.id || "") });
    this.load();
  },

  onPullDownRefresh() {
    this.load();
  },

  onFilterTap(event) {
    this.setData({ filter: event.currentTarget.dataset.key });
    this.load();
  },

  async load() {
    if (!this.data.activityId) {
      this.setData({ loading: false, error: "活动编号缺失" });
      return;
    }
    this.setData({ loading: true, error: "" });
    try {
      const detail = await request(`/api/activities/${this.data.activityId}`);
      const query = this.buildQuery();
      const data = await request(`/api/activities/${this.data.activityId}/registrations${query}`);
      const items = data.items.map((item) => ({
        ...item,
        selected: false,
        typeText: item.type === "signup" ? "报名" : "请假",
        statusText: STATUS_LABELS[item.status] || item.status,
        submitText: util.formatDateTime(item.submitTime),
        signTimeText: item.signTime ? util.formatDateTime(item.signTime) : ""
      }));
      this.setData({ title: detail.title, items, loading: false });
      wx.setNavigationBarTitle({ title: "审核报名" });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "名单加载失败" });
    } finally {
      wx.stopPullDownRefresh();
    }
  },

  buildQuery() {
    const filter = this.data.filter;
    if (filter === "signup" || filter === "leave") return `?type=${filter}`;
    if (filter === "pending") return "?status=pending";
    return `?status=${filter}`;
  },

  onToggle(event) {
    const id = Number(event.currentTarget.dataset.id);
    const items = this.data.items.map((item) => (
      item.id === id ? { ...item, selected: !item.selected } : item
    ));
    this.setData({ items });
  },

  onSelectAll() {
    const allSelected = this.data.items.length > 0 && this.data.items.every((item) => item.selected);
    const items = this.data.items.map((item) => ({ ...item, selected: !allSelected }));
    this.setData({ items });
  },

  async onOne(event) {
    const { id, decision } = event.currentTarget.dataset;
    await this.review({ registrationIds: [Number(id)], decision }, `已${decision === "approve" ? "通过" : "拒绝"}`);
  },

  async onBatch(event) {
    const decision = event.currentTarget.dataset.decision;
    const ids = this.data.items.filter((item) => item.selected).map((item) => item.id);
    if (!ids.length) {
      wx.showToast({ title: "请先勾选要处理的记录", icon: "none" });
      return;
    }
    const ok = await util.confirm(decision === "approve" ? "批量通过" : "批量拒绝", `确定要处理选中的 ${ids.length} 条记录吗？`);
    if (!ok) return;
    await this.review({ registrationIds: ids, decision }, `已处理 ${ids.length} 条`);
  },

  async review(payload, message) {
    this.setData({ busy: payload.decision, error: "" });
    try {
      const result = await request(`/api/activities/${this.data.activityId}/registrations/review-batch`, {
        method: "POST",
        data: payload
      });
      const failed = (result.results || []).filter((item) => item.status === "skipped");
      if (failed.length) {
        this.setData({ error: `${failed.length} 条记录未处理：${failed[0].note || '状态不允许'}` });
      } else {
        util.showSuccess(message);
      }
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "审核失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  async onExport() {
    this.setData({ busy: "export", error: "" });
    try {
      const data = await request(`/api/activities/${this.data.activityId}/export`);
      const filePath = await util.loadAuthenticatedFile(data.fileId, "xlsx");
      wx.openDocument({ filePath, fileType: "xlsx", showMenu: true });
    } catch (error) {
      this.setData({ error: error.message || "名单导出失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  onRetry() {
    this.load();
  }
});
