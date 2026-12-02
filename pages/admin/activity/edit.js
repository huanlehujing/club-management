const { request, ensureLogin } = require("../../../utils/api.js");
const util = require("../../../utils/util.js");

function defaultForm() {
  const now = Date.now();
  const start = util.toPicker(now + 24 * 3600 * 1000);
  const end = util.toPicker(now + 26 * 3600 * 1000);
  const deadline = util.toPicker(now + 12 * 3600 * 1000);
  return {
    title: "",
    content: "",
    location: "",
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    deadlineDate: deadline.date,
    deadlineTime: deadline.time,
    maxParticipants: "30",
    needApproval: false,
    needReminder: true,
    hostClubIds: []
  };
}

Page({
  data: {
    activityId: "",
    isNew: true,
    contentEditable: true,
    form: defaultForm(),
    clubOptions: [],
    detail: null,
    error: "",
    notice: "",
    busy: ""
  },

  onLoad(options) {
    if (!ensureLogin()) return;
    const id = String(options.id || "");
    this.setData({ activityId: id, isNew: !id });
    wx.setNavigationBarTitle({ title: id ? "编辑活动" : "发布活动" });
    this.load();
  },

  async load() {
    this.setData({ error: "" });
    try {
      const [me, clubData] = await Promise.all([
        request("/api/auth/me"),
        request("/api/clubs")
      ]);
      const isSuperAdmin = Boolean(me.account && me.account.role === "super_admin");
      const adminIds = (me.clubs || []).filter((club) => club.role === "admin").map((club) => String(club.id));
      const clubOptions = clubData.items
        .filter((club) => club.status === "active" && (isSuperAdmin || adminIds.includes(String(club.id))))
        .map((club) => ({ ...club, checked: false }));
      let form = this.data.form;
      let detail = null;
      if (!this.data.isNew) {
        detail = await request(`/api/activities/${this.data.activityId}`);
        const start = util.toPicker(detail.startTime);
        const end = util.toPicker(detail.endTime);
        const deadline = util.toPicker(detail.registrationDeadline);
        form = {
          ...form,
          title: detail.title,
          content: detail.content,
          location: detail.location,
          startDate: start.date,
          startTime: start.time,
          endDate: end.date,
          endTime: end.time,
          deadlineDate: deadline.date,
          deadlineTime: deadline.time,
          maxParticipants: String(detail.maxParticipants),
          needApproval: detail.needApproval,
          needReminder: detail.needReminder,
          hostClubIds: detail.hostClubIds.map(String)
        };
      }
      const selected = form.hostClubIds.map(String);
      clubOptions.forEach((club) => {
        club.checked = selected.includes(String(club.id));
      });
      if (this.data.isNew && clubOptions.length) {
        form.hostClubIds = [String(clubOptions[0].id)];
        clubOptions[0].checked = true;
      }
      this.setData({
        form,
        clubOptions,
        detail,
        contentEditable: this.data.isNew || Date.now() <= detail.registrationDeadline
      });
    } catch (error) {
      this.setData({ error: error.message || "活动信息加载失败" });
    }
  },

  onInput(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onPickerChange(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: event.detail.value });
  },

  onSwitchChange(event) {
    const field = event.currentTarget.dataset.field;
    this.setData({ [`form.${field}`]: Boolean(event.detail.value) });
  },

  onClubToggle(event) {
    const id = String(event.currentTarget.dataset.id);
    const options = this.data.clubOptions.map((club) => ({ ...club }));
    const index = options.findIndex((club) => String(club.id) === id);
    if (index < 0) return;
    options[index].checked = !options[index].checked;
    const selected = options.filter((club) => club.checked).map((club) => String(club.id));
    this.setData({ clubOptions: options, "form.hostClubIds": selected });
  },

  buildPayload() {
    const form = this.data.form;
    const startTime = util.fromPicker(form.startDate, form.startTime);
    const endTime = util.fromPicker(form.endDate, form.endTime);
    const deadline = util.fromPicker(form.deadlineDate, form.deadlineTime);
    if (!form.title.trim() || !form.content.trim() || !form.location.trim()) {
      throw { message: "标题、内容和地点都要填写" };
    }
    if (![startTime, endTime, deadline].every(Number.isFinite)) {
      throw { message: "请完整填写日期和时间" };
    }
    if (startTime >= endTime) throw { message: "开始时间必须早于结束时间" };
    if (deadline > startTime) throw { message: "报名截止时间不能晚于开始时间" };
    if (!form.hostClubIds.length) throw { message: "至少选择一个主办社团" };
    const payload = {
      title: form.title.trim(),
      content: form.content.trim(),
      location: form.location.trim(),
      startTime,
      endTime,
      registrationDeadline: deadline,
      needReminder: Boolean(form.needReminder),
      hostClubIds: form.hostClubIds.map(Number)
    };
    if (this.data.isNew) {
      const max = Number(form.maxParticipants);
      if (!Number.isInteger(max) || max < 1 || max > 10000) {
        throw { message: "人数上限应为 1 至 10000 的整数" };
      }
      payload.maxParticipants = max;
      payload.needApproval = Boolean(form.needApproval);
    }
    return payload;
  },

  async onSave() {
    if (this.data.busy) return;
    this.setData({ error: "", notice: "" });
    let payload;
    try {
      payload = this.buildPayload();
    } catch (error) {
      this.setData({ error: error.message });
      return;
    }
    this.setData({ busy: "save" });
    try {
      if (this.data.isNew) {
        const data = await request("/api/activities", { method: "POST", data: payload });
        wx.redirectTo({ url: `/pages/admin/activity/edit?id=${data.id}` });
        return;
      }
      if (!this.data.contentEditable) {
        throw { message: "报名截止后不能编辑活动内容" };
      }
      await request(`/api/activities/${this.data.activityId}`, { method: "PATCH", data: payload });
      this.setData({ notice: "已保存" });
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "保存失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  async onChangeStatus(event) {
    const status = event.currentTarget.dataset.status;
    const title = status === "finished" ? "标记活动已结束" : "标记回顾已整理";
    const ok = await util.confirm(title, "确定要修改活动状态吗？");
    if (!ok) return;
    this.setData({ busy: "status", error: "" });
    try {
      await request(`/api/activities/${this.data.activityId}`, {
        method: "PATCH",
        data: { status }
      });
      util.showSuccess("状态已更新");
      await this.load();
    } catch (error) {
      this.setData({ error: error.message || "状态更新失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  async onDelete() {
    const ok = await util.confirm("删除活动", "删除后无法恢复。若有人订阅了提醒，通知发送失败时活动会保留。确定继续吗？");
    if (!ok) return;
    this.setData({ busy: "delete", error: "" });
    try {
      await request(`/api/activities/${this.data.activityId}`, { method: "DELETE" });
      util.showSuccess("活动已删除");
      setTimeout(() => wx.navigateBack(), 600);
    } catch (error) {
      this.setData({ error: error.message || "删除失败" });
    } finally {
      this.setData({ busy: "" });
    }
  },

  onNavigate(event) {
    wx.navigateTo({ url: event.currentTarget.dataset.url });
  }
});
