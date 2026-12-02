import { getSetting, setSetting } from "../db.js";
import { refreshCheckinTokens } from "../services/checkin.js";
import { sendActivityReminders } from "../services/subscriptions.js";
import { runBackup } from "../services/backup.js";
import { createAlert } from "../services/alerts.js";
import { runPatrol } from "../ai/workflow.js";

function patrolFailureBody(error) {
  const code = error && error.code;
  if (code === "PROMPT_NOT_PUBLISHED") {
    return "原因：负责写巡检报告的提示词还没有发布。\n处理办法：到 管理后台 → 提示词 页面，检查并发布后再试。";
  }
  if (code === "AI_UNAVAILABLE") {
    return "原因：AI 服务暂时联系不上（可能所有服务都在暂停中）。\n处理办法：稍后到 AI 控制台点“立即巡检”重试；如果一直失败，把这条告警发给技术人员。";
  }
  if (code === "PATROL_PARSE_FAILED") {
    return "原因：AI 这次的报告内容不符合要求，没有采用。\n处理办法：稍后点“立即巡检”再试一次即可。";
  }
  return "原因：巡检过程中出现了意外问题。\n处理办法：稍后到 AI 控制台点“立即巡检”重试；如果一直失败，把这条告警发给技术人员。";
}

export function startScheduler({ db, config, intervalMs = 30_000 }) {
  let running = false;

  async function tick() {
    if (running) return;
    running = true;
    try {
      const now = Date.now();
      setSetting(db, "scheduler_heartbeat", now);
      refreshCheckinTokens(db, config, now);

      const hourKey = `${new Date(now).toISOString().slice(0, 13)}`;
      if (getSetting(db, "last_reminder_hour") !== hourKey) {
        setSetting(db, "last_reminder_hour", hourKey);
        const result = await sendActivityReminders(db, config, now);
        if (result.sent || result.failed) setSetting(db, "last_reminder_result", { ...result, at: now });
      }

      const date = new Date(now);
      const dayKey = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
      if (date.getHours() >= 3 && getSetting(db, "last_backup_day") !== dayKey) {
        setSetting(db, "last_backup_day", dayKey);
        runBackup(db, config, now);
      }
      if (date.getHours() >= 8 && getSetting(db, "last_patrol_day") !== dayKey) {
        setSetting(db, "last_patrol_day", dayKey);
        const enabledLines = db.prepare("SELECT COUNT(*) AS c FROM ai_lines WHERE enabled = 1").get().c;
        if (enabledLines > 0) {
          try {
            await runPatrol(db, config, { trigger: "scheduled", now });
          } catch (error) {
            createAlert(db, { level: "warning", source: "patrol", title: "今天的自动巡检没有完成", body: patrolFailureBody(error) });
          }
        }
      }
    } finally {
      running = false;
    }
  }

  const timer = setInterval(() => {
    tick().catch((error) => console.error("定时任务执行失败", error));
  }, intervalMs);
  timer.unref();
  tick().catch((error) => console.error("定时任务首次执行失败", error));
  return {
    stop() {
      clearInterval(timer);
    },
    tick
  };
}
