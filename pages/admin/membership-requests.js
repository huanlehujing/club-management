const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    clubId: "",
    clubs: [],
    clubNames: [],
    clubIndex: 0,
    status: "pending",
    items: [],
    loading: true,
    error: ""
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const clubId = String(options.clubId || "");
    this.setData({ clubId });
    if (!clubId) this.loadClubs();
    else this.load();
  },

  async loadClubs() {
    try {
      const data = await request("/api/auth/me");
      const clubs = (data.clubs || [])
        .filter((club) => club.role === "admin")
        .map((club) => ({ id: String(club.clubId), name: club.name }));
      const isSuper = Boolean(data.account && data.account.role === "super_admin");
      if (isSuper) {
        const all = await request("/api/clubs");
        clubs.length = 0;
        all.items.forEach((club) => clubs.push({ id: String(club.id), name: club.name }));
      }
      this.setData({ clubs, clubNames: clubs.map((club) => club.name) });
      if (clubs.length) {
        this.setData({ clubId: clubs[0].id });
        this.load();
      } else {
        this.setData({ loading: false, error: "你还没有管理任何社团" });
      }
    } catch (error) {
      this.setData({ loading: false, error: error.message || "社团列表加载失败" });
    }
  },

  onClubChange(event) {
    const index = Number(event.detail.value);
    const club = this.data.clubs[index];
    if (!club) return;
    this.setData({ clubIndex: index, clubId: club.id });
    this.load();
  },

  onStatusTap(event) {
    this.setData({ status: event.currentTarget.dataset.status });
    this.load();
  },

  async load() {
    if (!this.data.clubId) return;
    this.setData({ loading: true, error: "" });
    try {
      const data = await request(`/api/clubs/${this.data.clubId}/requests?status=${this.data.status}`);
      const items = data.items.map((item) => ({
        ...item,
        submitText: util.formatDateTime(item.submitTime),
        statusText: item.status === "pending" ? "等待审核" : item.status === "approved" ? "已通过" : "未通过"
      }));
      this.setData({ items, loading: false });
    } catch (error) {
      this.setData({ loading: false, error: error.message || "申请列表加载失败" });
    }
  },

  async onReview(event) {
    const { id, decision } = event.currentTarget.dataset;
    const ok = await util.confirm(decision === "approve" ? "通过申请" : "拒绝申请", "确定要处理这条入社申请吗？");
    if (!ok) return;
    this.setData({ error: "" });
    try {
      await request(`/api/clubs/${this.data.clubId}/requests/${id}/review`, {
        method: "POST",
        data: { decision }
      });
      util.showSuccess(decision === "approve" ? "已通过" : "已拒绝");
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "处理失败" });
    }
  },

  onRetry() {
    this.load();
  }
});
