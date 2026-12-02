const { request, ensureLogin } = require("../../utils/api.js");
const util = require("../../utils/util.js");

Page({
  data: {
    activityId: "",
    title: "",
    staffCandidates: [],
    managerCandidates: [],
    staffIds: [],
    managerIds: [],
    staffLocked: false,
    error: "",
    notice: "",
    busy: false
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    this.setData({ activityId: String(options.id || "") });
    this.load();
  },

  async load() {
    this.setData({ error: "" });
    try {
      const detail = await request(`/api/activities/${this.data.activityId}`);
      const registrations = await request(`/api/activities/${this.data.activityId}/registrations?type=signup&status=approved`);
      const staffCandidates = registrations.items.map((item) => ({
        accountId: item.accountId,
        name: item.name,
        studentId: item.studentId,
        className: item.className
      }));
      const seen = new Map();
      for (const clubId of detail.hostClubIds) {
        try {
          const data = await request(`/api/clubs/${clubId}/members`);
          data.items.forEach((member) => {
            if (!seen.has(member.accountId)) seen.set(member.accountId, member);
          });
        } catch (error) {
          // 没有该社团管理权限时跳过
        }
      }
      const staffIds = detail.checkinStaffIds.map(String);
      const managerIds = detail.archiveManagerIds.map(String);
      this.setData({
        title: detail.title,
        staffCandidates: staffCandidates.map((item) => ({ ...item, checked: staffIds.includes(String(item.accountId)) })),
        managerCandidates: Array.from(seen.values()).map((item) => ({ ...item, checked: managerIds.includes(String(item.accountId)) })),
        staffIds,
        managerIds,
        staffLocked: Date.now() > detail.endTime
      });
      wx.setNavigationBarTitle({ title: "设置活动人员" });
    } catch (error) {
      this.setData({ error: error.message || "人员信息加载失败" });
    }
  },

  onToggle(event) {
    const { kind, id } = event.currentTarget.dataset;
    const key = kind === "staff" ? "staffIds" : "managerIds";
    const candidateKey = kind === "staff" ? "staffCandidates" : "managerCandidates";
    const current = this.data[key].map(String);
    const index = current.indexOf(String(id));
    if (index >= 0) current.splice(index, 1);
    else current.push(String(id));
    const candidates = this.data[candidateKey].map((item) => (
      String(item.accountId) === String(id) ? { ...item, checked: !item.checked } : item
    ));
    this.setData({ [key]: current, [candidateKey]: candidates });
  },

  async onSave() {
    if (this.data.busy) return;
    this.setData({ busy: true, error: "", notice: "" });
    try {
      const payload = {
        archiveManagerIds: this.data.managerIds.map(Number)
      };
      if (!this.data.staffLocked) payload.checkinStaffIds = this.data.staffIds.map(Number);
      await request(`/api/activities/${this.data.activityId}`, { method: "PATCH", data: payload });
      util.showSuccess("人员设置已保存");
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "保存失败" });
    } finally {
      this.setData({ busy: false });
    }
  }
});
