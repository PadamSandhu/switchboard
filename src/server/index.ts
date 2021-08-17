import path from "path";
import { buildApp } from "./app";
import { SwitchboardStore } from "./store";

async function main() {
  const port = Number(process.env.PORT || 4100);
  const host = process.env.HOST || "0.0.0.0";
  const dbPath =
    process.env.SWITCHBOARD_DB_PATH ||
    path.join(process.cwd(), "switchboard.sqlite");

  const store = await SwitchboardStore.create(dbPath);
  const { app } = buildApp({ store, logger: true });

  const shutdown = async () => {
    await app.close();
    store.close();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await app.listen(port, host);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
