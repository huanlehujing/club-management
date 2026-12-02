import { ApiError, Errors } from "../errors.js";

export function isWechatConfigured(config) {
  return Boolean(config.wxAppId && config.wxSecret);
}

const tokenCache = { value: null, expiresAt: 0 };

async function getAccessToken(config) {
  if (tokenCache.value && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.value;
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(config.wxAppId)}&secret=${encodeURIComponent(config.wxSecret)}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const body = await response.json();
  if (!body.access_token) {
    throw new ApiError("WECHAT_TOKEN_FAILED", `获取微信 access_token 失败：${body.errcode ?? ""} ${body.errmsg ?? ""}`.trim(), 502);
  }
  tokenCache.value = body.access_token;
  tokenCache.expiresAt = Date.now() + (body.expires_in || 7200) * 1000;
  return tokenCache.value;
}

export async function code2session(config, code) {
  if (!isWechatConfigured(config)) throw Errors.wechatNotConfigured();
  const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(config.wxAppId)}&secret=${encodeURIComponent(config.wxSecret)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  const body = await response.json();
  if (!body.openid) {
    throw new ApiError("WECHAT_LOGIN_FAILED", `微信登录失败：${body.errcode ?? ""} ${body.errmsg ?? ""}`.trim(), 502);
  }
  return body.openid;
}

export async function sendSubscribeMessage(config, { openid, templateId, page, data }) {
  if (!isWechatConfigured(config)) throw Errors.wechatNotConfigured();
  if (!templateId) {
    throw new ApiError("WECHAT_TEMPLATE_MISSING", "订阅消息模板编号未配置（SUBSCRIBE_TEMPLATE_ID）", 503);
  }
  const accessToken = await getAccessToken(config);
  const response = await fetch(`https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${encodeURIComponent(accessToken)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      touser: openid,
      template_id: templateId,
      page,
      miniprogram_state: "trial",
      lang: "zh_CN",
      data
    }),
    signal: AbortSignal.timeout(15_000)
  });
  const body = await response.json();
  if (body.errcode !== 0) {
    throw new ApiError("WECHAT_SEND_FAILED", `订阅消息发送失败：${body.errcode} ${body.errmsg}`, 502);
  }
  return true;
}
