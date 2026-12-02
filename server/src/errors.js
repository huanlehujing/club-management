export class ApiError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

export const Errors = {
  unauthorized() {
    return new ApiError("UNAUTHORIZED", "请先登录", 401);
  },
  mustChangePassword() {
    return new ApiError("MUST_CHANGE_PASSWORD", "请先修改初始密码", 403);
  },
  forbidden(message = "没有操作权限") {
    return new ApiError("FORBIDDEN", message, 403);
  },
  notFound(message = "数据不存在或已被删除") {
    return new ApiError("NOT_FOUND", message, 404);
  },
  validation(message) {
    return new ApiError("VALIDATION_FAILED", message, 400);
  },
  conflict(code, message) {
    return new ApiError(code, message, 409);
  },
  wechatNotConfigured(message = "微信接口尚未配置，请在 server/.env 填写 WX_APPID、WX_SECRET 并重启") {
    return new ApiError("WECHAT_NOT_CONFIGURED", message, 503);
  },
  aiUnavailable(message = "AI 暂时不可用，请稍后再试") {
    return new ApiError("AI_UNAVAILABLE", message, 503);
  }
};
