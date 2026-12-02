export function describeAiFailure(message = "") {
  const text = String(message);
  if (/aborted|timeout|ETIMEDOUT|UND_ERR/i.test(text)) return "等了很久也没有收到对方的回应（对方太慢或网络不通）";
  if (/HTTP 401|HTTP 403|invalid.*key|unauthor/i.test(text)) return "AI 服务的账号密钥可能失效了";
  if (/HTTP 429|rate limit/i.test(text)) return "请求太频繁，被 AI 服务暂时拦下了";
  if (/HTTP 5\d\d/.test(text)) return "AI 服务那边的服务器出故障了";
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|getaddrinfo|EAI_AGAIN/i.test(text)) return "网络连不上 AI 服务";
  return "原因暂时判断不出来";
}

export function describeWechatFailure(message = "") {
  const text = String(message);
  if (/没有绑定微信/.test(text)) return "对方还没有绑定微信，消息发不到他那里";
  if (/43101/.test(text)) return "对方之前没有同意接收，这次授权用掉了";
  if (/40003/.test(text)) return "接收人的微信账号异常，消息没有送达";
  if (/47003/.test(text)) return "提醒内容的格式不符合微信要求（把这条告警交给技术人员处理）";
  if (/40001|WECHAT_TOKEN_FAILED|access_token/i.test(text)) return "微信登录参数不正确或已过期（把这条告警交给技术人员处理）";
  if (/WECHAT_NOT_CONFIGURED|未配置|TEMPLATE_MISSING/.test(text)) return "微信提醒功能还没有开通（找技术人员填写参数）";
  if (/HTTP 5\d\d|WECHAT_SEND_FAILED/i.test(text)) return "微信那边的服务暂时出错";
  return "原因暂时判断不出来";
}
