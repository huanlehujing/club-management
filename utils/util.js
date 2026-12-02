const config = require("./config.js");
const api = require("./api.js");

const SIGNUP_LABELS = {
  approved: "报名成功",
  pending: "待审核",
  waitlisted: "排队中",
  rejected: "未通过"
};

const LEAVE_LABELS = {
  approved: "已同意",
  pending: "待审核",
  rejected: "未同意"
};

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatDateTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatTime(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toPicker(value) {
  const ms = value || Date.now();
  return { date: formatDate(ms), time: formatTime(ms) };
}

function fromPicker(date, time) {
  if (!date || !time) return NaN;
  const dateParts = String(date).split("-").map(Number);
  const timeParts = String(time).split(":").map(Number);
  if (dateParts.length !== 3 || timeParts.length !== 2) return NaN;
  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  if (![year, month, day, hour, minute].every(Number.isFinite)) return NaN;
  // 用数值构造本地时间，避免 iOS 把 "YYYY-MM-DDTHH:mm:ss" 当 UTC 解析导致差 8 小时
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

function phaseLabel(activity) {
  if (!activity) return { tone: "open", text: "报名中" };
  if (activity.phase === "archived") return { tone: "archived", text: "回顾已整理" };
  if (activity.phase === "finished" || activity.phase === "ended") return { tone: "ended", text: "已结束" };
  if (activity.phase === "ongoing") return { tone: "live", text: "进行中" };
  if (!activity.openForSignup) {
    if (Number(activity.remaining) === 0) return { tone: "full", text: "名额已满" };
    return { tone: "closed", text: "报名已截止" };
  }
  return { tone: "open", text: "报名中" };
}

function clampText(text, length) {
  const value = String(text || "").replace(/\s+/g, " ").trim();
  return value.length > length ? `${value.slice(0, length)}…` : value;
}

function showError(error) {
  const message = (error && error.message) || "操作失败，请稍后重试";
  wx.showToast({ title: message.slice(0, 28), icon: "none", duration: 2200 });
}

function showSuccess(message) {
  wx.showToast({ title: message, icon: "success", duration: 1500 });
}

function confirm(title, content) {
  return new Promise((resolve) => {
    wx.showModal({
      title,
      content,
      success(res) {
        resolve(Boolean(res.confirm));
      },
      fail() {
        resolve(false);
      }
    });
  });
}

function dataUrlToTempFile(dataUrl, prefix) {
  if (!dataUrl || typeof dataUrl !== "string") return "";
  const matched = /^data:image\/(\w+);base64,(.+)$/.exec(dataUrl);
  if (!matched) return "";
  const extension = matched[1] === "jpeg" ? "jpg" : matched[1];
  const filePath = `${wx.env.USER_DATA_PATH}/${prefix || "image"}-${Date.now()}.${extension}`;
  try {
    wx.getFileSystemManager().writeFileSync(filePath, matched[2], "base64");
    return filePath;
  } catch (err) {
    return "";
  }
}

function loadAuthenticatedFile(fileId, extension) {
  return new Promise((resolve, reject) => {
    if (!fileId) {
      reject({ code: "NO_FILE", message: "没有文件" });
      return;
    }
    wx.request({
      url: config.getApiBase() + `/api/files/${fileId}`,
      method: "GET",
      header: { Authorization: `Bearer ${api.getToken()}` },
      responseType: "arraybuffer",
      success(res) {
        if (res.statusCode !== 200 || !res.data) {
          reject({ code: "FILE_FAILED", message: "文件加载失败" });
          return;
        }
        const contentType = String((res.header && (res.header["Content-Type"] || res.header["content-type"])) || "");
        const autoExtension = contentType.indexOf("png") >= 0 ? "png"
          : contentType.indexOf("gif") >= 0 ? "gif"
          : contentType.indexOf("webp") >= 0 ? "webp"
          : contentType.indexOf("jpeg") >= 0 ? "jpg"
          : "jpg";
        const resolvedExtension = extension === "auto" ? autoExtension : (extension || "bin");
        const filePath = `${wx.env.USER_DATA_PATH}/file-${fileId}-${Date.now()}.${resolvedExtension}`;
        try {
          wx.getFileSystemManager().writeFileSync(filePath, wx.arrayBufferToBase64(res.data), "base64");
          resolve(filePath);
        } catch (err) {
          reject({ code: "FILE_WRITE_FAILED", message: "文件缓存失败" });
        }
      },
      fail() {
        reject({ code: "NETWORK", message: "文件加载失败，请检查网络" });
      }
    });
  });
}

function loadAuthenticatedImage(fileId) {
  return loadAuthenticatedFile(fileId, "auto");
}

function extractCheckinCode(text) {
  const value = String(text || "").trim();
  const matched = value.match(/club1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/);
  return matched ? matched[0] : value;
}

module.exports = {
  SIGNUP_LABELS,
  LEAVE_LABELS,
  formatDateTime,
  formatDate,
  formatTime,
  toPicker,
  fromPicker,
  phaseLabel,
  clampText,
  showError,
  showSuccess,
  confirm,
  dataUrlToTempFile,
  loadAuthenticatedFile,
  loadAuthenticatedImage,
  extractCheckinCode
};
