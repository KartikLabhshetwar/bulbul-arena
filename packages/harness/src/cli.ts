import { createDb } from "@bulbul-arena/db";

import { HELP_TEXT, parseArgs } from "./args";
import { loadConfig } from "./config";
import { exportReports } from "./reports";
import { runHarness } from "./run";

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP_TEXT);
    return;
  }
  const cfg = loadConfig();
  const db = createDb({ DATABASE_URL: cfg.databaseUrl });

  if (args.reportOnly) {
    const exported = await exportReports(db);
    console.log(`Reports → ${exported.resultsPath} (${exported.rows} runs, ${exported.bugs} bug cards)`);
    return;
  }

  const summary = await runHarness(cfg, args, db);
  if (summary.failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
