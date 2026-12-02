import { Errors } from "../errors.js";
import { hasRecentAlert, createAlert } from "./alerts.js";
import { getActivityRow } from "./activities.js";
import { isWechatConfigured, sendSubscribeMessage } from "./wechat.js";
import { describeWechatFailure } from "./plainErrors.js";

export function saveSubscription(db, account, activityId, subscribed, now = Date.now()) {
  const row = getActivityRow(db, activityId);
  if (!row) throw Errors.notFound("活动不存在");
  const existing = db.prepare("SELECT * FROM subscriptions WHERE activity_id = ? AND account_id = ?").get(activityId, account.id);
  if (existing) {
    db.prepare("UPDATE subscriptions SET subscribed = ?, consumed = ?, updated_at = ? WHERE id = ?").run(
      subscribed ? 1 : 0,
      subscribed ? 0 : existing.consumed,
      now,
      existing.id
    );
    return;
  }
  db.prepare("INSERT INTO subscriptions (activity_id, account_id, subscribed, consumed, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)").run(
    activityId,
    account.id,
    subscribed ? 1 : 0,
    now,
    now
  );
}

function formatReminderTime(ms) {
  const date = new Date(ms);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export async function sendActivityReminders(db, config, now = Date.now()) {
  const targets = db.prepare(
    "SELECT * FROM activities WHERE need_reminder = 1 AND status = 'published' AND start_time > ? AND start_time <= ?"
  ).all(now, now + 2 * 60 * 60 * 1000);
  let sent = 0;
  let failed = 0;
  for (const activity of targets) {
    const subscribers = db.prepare(
      `SELECT s.account_id, a.openid FROM subscriptions s JOIN accounts a ON a.id = s.account_id
       WHERE s.activity_id = ? AND s.subscribed = 1 AND s.consumed = 0`
    ).all(activity.id);
    if (!subscribers.length) continue;
    if (!isWechatConfigured(config) || !config.subscribeTemplateId) {
      if (!hasRecentAlert(db, { source: "job", title: "微信提醒还没有开通", sinceMs: 12 * 60 * 60 * 1000 })) {
        createAlert(db, {
          level: "warning",
          source: "job",
          title: "微信提醒还没有开通",
          body: "有活动快要开始了，需要给同意了提醒的同学发微信消息，但这个功能还没有开通。不开通不影响报名和签到，只是大家收不到微信提醒。\n开通办法：请技术人员在服务器的配置文件里填写微信小程序的三个参数（WX_APPID、WX_SECRET、SUBSCRIBE_TEMPLATE_ID），然后重启服务。"
        });
      }
      continue;
    }
    for (const subscriber of subscribers) {
      try {
        await sendSubscribeMessage(config, {
          openid: subscriber.openid,
          templateId: config.subscribeTemplateId,
          page: "pages/activities/index",
          data: {
            thing1: { value: activity.title.slice(0, 20) },
            time2: { value: formatReminderTime(activity.start_time) },
            thing3: { value: activity.location.slice(0, 20) }
          }
        });
        db.prepare("UPDATE subscriptions SET consumed = 1, updated_at = ? WHERE activity_id = ? AND account_id = ?").run(now, activity.id, subscriber.account_id);
        sent += 1;
      } catch (error) {
        failed += 1;
        if (!hasRecentAlert(db, { source: "job", title: "活动提醒没有发出去", sinceMs: 6 * 60 * 60 * 1000 })) {
          createAlert(db, {
            level: "warning",
            source: "job",
            title: "活动提醒没有发出去",
            body: `给同学发送「${activity.title}」的微信提醒时没有成功。\n原因：${describeWechatFailure(error.message)}。\n不影响活动本身；可以稍后再试，如果一直失败，把这条告警发给技术人员。`
          });
        }
      }
    }
  }
  return { sent, failed };
}
