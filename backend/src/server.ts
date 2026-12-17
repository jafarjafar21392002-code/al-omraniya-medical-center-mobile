import { createApp } from "./app";
import pool, { connectDatabase } from "./config/database";
import { reminders } from "./reminders";
connectDatabase()
  .then(() => {
    const server = createApp().listen(
      Number(process.env.PORT || 4000),
      process.env.HOST || "0.0.0.0",
      () => console.log("API ready"),
    );
    const timer = setInterval(
      () => void reminders().catch(() => console.error("Reminder job failed")),
      60000,
    );
    timer.unref();
    const stop = () => {
      clearInterval(timer);
      server.close(() => void pool.end().then(() => process.exit(0)));
    };
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
  })
  .catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
