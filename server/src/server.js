import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import { createApp } from "./app.js";
import { seedPrompts } from "./ai/prompts.js";
import { startScheduler } from "./jobs/scheduler.js";

const config = loadConfig();
const db = openDatabase(config);
seedPrompts(db);

const app = createApp({ db, config });
const server = app.listen(config.port, () => {
  console.log(`后端已启动：http://localhost:${config.port}`);
});

const scheduler = config.schedulerEnabled ? startScheduler({ db, config }) : null;

function shutdown() {
  console.log("正在关闭……");
  if (scheduler) scheduler.stop();
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
