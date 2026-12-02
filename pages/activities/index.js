const { request, getToken, clearSession } = require("../../utils/api.js");

const PAGE_SIZE = 20;
const CLUB_COLORS = ["#5b8f70", "#c58b4b", "#6f86b5", "#a67593", "#4f9691", "#b06f5f"];

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (number) => String(number).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function createActivityViewModel(activity) {
  const clubNames = Array.isArray(activity.hostClubs) && activity.hostClubs.length
    ? activity.hostClubs.map((club) => club.name)
    : ["主办社团"];
  const approvedSignupCount = Number(activity.approvedSignupCount) || 0;
  const maxParticipants = Number(activity.maxParticipants) || 0;
  const remaining = typeof activity.remaining === "number" ? activity.remaining : Math.max(maxParticipants - approvedSignupCount, 0);

  let statusTone = "open";
  let statusText = "报名中";
  if (activity.phase === "archived") {
    statusTone = "archived";
    statusText = "回顾已整理";
  } else if (activity.phase === "finished" || activity.phase === "ended") {
    statusTone = "ended";
    statusText = "已结束";
  } else if (activity.phase === "ongoing") {
    statusTone = "live";
    statusText = "进行中";
  } else if (!activity.openForSignup) {
    if (remaining === 0) {
      statusTone = "full";
      statusText = "名额已满";
    } else {
      statusTone = "closed";
      statusText = "报名已截止";
    }
  }

  let capacityText = `剩余 ${remaining} 个名额`;
  if (statusTone === "ended" || statusTone === "archived") {
    capacityText = "活动已结束";
  } else if (remaining === 0) {
    capacityText = "名额已满";
  } else if (statusTone === "closed") {
    capacityText = "报名已截止";
  }

  const content = String(activity.content || "").replace(/\s+/g, " ").trim();
  const contentPreview = content.length > 72 ? `${content.slice(0, 72)}…` : content;
  const capacityPercent = maxParticipants > 0 ? Math.min(100, Math.round((approvedSignupCount / maxParticipants) * 100)) : 0;

  return {
    id: activity.id,
    title: activity.title,
    location: activity.location,
    clubNames,
    clubInitial: clubNames[0].slice(0, 1),
    startTimeText: formatDateTime(activity.startTime) || "时间待定",
    deadlineText: formatDateTime(activity.registrationDeadline) || "未设置",
    contentPreview,
    approvedSignupCount,
    maxParticipants,
    capacityPercent,
    capacityText,
    hasCapacity: Boolean(activity.openForSignup),
    statusTone,
    statusText,
    needApproval: Boolean(activity.needApproval),
    showArchiveHint: statusTone === "ended" || statusTone === "archived"
  };
}

Page({
  data: {
    clubs: [],
    clubFilters: [{ id: "", name: "全部", color: "" }],
    selectedClubId: "",
    selectedClubName: "全校活动",
    activities: [],
    total: 0,
    page: 0,
    hasMore: true,
    loading: true,
    loadingMore: false,
    refreshing: false,
    error: "",
    clubError: "",
    keyword: "",
    searchValue: ""
  },

  onLoad() {
    if (!getToken()) {
      wx.reLaunch({ url: "/pages/login/index" });
      return;
    }
    this.loadClubs();
    this.loadActivities(true);
  },

  onPullDownRefresh() {
    this.loadClubs();
    this.loadActivities(true);
  },

  onReachBottom() {
    this.loadActivities(false);
  },

  onShareAppMessage() {
    return {
      title: "全校校园活动",
      path: "/pages/activities/index"
    };
  },

  handleAuthError(error) {
    if (error && error.code === "UNAUTHORIZED") {
      clearSession();
      wx.reLaunch({ url: "/pages/login/index" });
      return true;
    }
    return false;
  },

  async loadClubs() {
    try {
      const data = await request("/api/clubs", { token: getToken() });
      const clubs = data.items
        .filter((club) => club.status === "active")
        .map((club, index) => ({
          id: String(club.id),
          name: club.name,
          color: CLUB_COLORS[index % CLUB_COLORS.length]
        }));
      const clubFilters = [{ id: "", name: "全部", color: "" }].concat(clubs);
      this.setData({ clubs, clubFilters, clubError: "" });
      this.enrichActivities();
    } catch (error) {
      if (this.handleAuthError(error)) return;
      this.setData({ clubError: error.message || "社团列表加载失败，请稍后重试" });
    }
  },

  async loadActivities(reset) {
    if (!reset && (this.requesting || !this.data.hasMore)) {
      return;
    }
    const requestId = (this.requestId || 0) + 1;
    this.requestId = requestId;
    this.requesting = true;
    const page = reset ? 1 : this.data.page + 1;
    const shouldShowInitialLoading = reset && this.data.activities.length === 0;
    const shouldShowRefresh = reset && this.data.activities.length > 0;

    this.setData({
      loading: shouldShowInitialLoading,
      loadingMore: !reset,
      refreshing: shouldShowRefresh,
      error: ""
    });

    try {
      let path = `/api/activities?page=${page}&pageSize=${PAGE_SIZE}`;
      if (this.data.selectedClubId) {
        path += `&hostClubId=${this.data.selectedClubId}`;
      }
      if (this.data.keyword) {
        path += `&keyword=${encodeURIComponent(this.data.keyword)}`;
      }
      const data = await request(path, { token: getToken() });
      if (requestId !== this.requestId) return;
      this.rawActivities = data.items;
      const items = data.items.map(createActivityViewModel);
      this.setData({
        activities: reset ? items : this.data.activities.concat(items),
        total: data.total,
        page,
        hasMore: data.hasMore
      });
    } catch (error) {
      if (requestId !== this.requestId) return;
      if (this.handleAuthError(error)) return;
      this.setData({ error: error.message || "活动加载失败，请稍后重试" });
    } finally {
      if (requestId === this.requestId) {
        this.requesting = false;
        this.setData({
          loading: false,
          loadingMore: false,
          refreshing: false
        });
        if (reset) {
          wx.stopPullDownRefresh();
        }
      }
    }
  },

  enrichActivities() {
    if (!this.rawActivities) return;
    this.setData({ activities: this.rawActivities.map(createActivityViewModel) });
  },

  onSearchInput(event) {
    const value = event.detail.value;
    this.setData({ searchValue: value });
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.setData({ keyword: value.trim() });
      this.loadActivities(true);
    }, 300);
  },

  onSearchClear() {
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.setData({ keyword: "", searchValue: "" });
    this.loadActivities(true);
  },

  onClubTap(event) {
    const selectedClubId = String(event.currentTarget.dataset.id || "");
    if (selectedClubId === this.data.selectedClubId) {
      return;
    }
    const selectedFilter = this.data.clubFilters.find((filter) => filter.id === selectedClubId);
    this.rawActivities = null;
    this.setData({
      selectedClubId,
      selectedClubName: selectedFilter ? selectedFilter.name : "全校活动",
      activities: [],
      total: 0,
      page: 0,
      hasMore: true,
      error: ""
    });
    this.loadActivities(true);
  },

  onActivityTap(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({ url: `/pages/activity/detail?id=${id}` });
  },

  onRetryActivities() {
    this.loadActivities(true);
  },

  onRetryClubs() {
    this.loadClubs();
  }
});
