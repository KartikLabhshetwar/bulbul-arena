import type { ModelKey } from "./config";

export interface RunArgs {
  models: ModelKey[];
  languages: string[] | null;
  categories: string[] | null;
  limit: number | null;
  force: boolean;
  dryRun: boolean;
  noJudge: boolean;
  reportOnly: boolean;
  regrade: boolean;
  voiceOverrides: Record<string, string>;
  help: boolean;
}

export const HELP_TEXT = `Bulbul Arena harness

Usage: bun run harness -- [options]

  --model <pro|baseline|all>     Which voices to synthesise (default: all)
  --lang <hi-IN,ta-IN>           Restrict to languages
  --category <code-mix,emotion>  Restrict to corpus categories
  --limit <n>                    Only the first n prompts of the slice
  --voice <lang=speaker>         Override the primary speaker for a language (repeatable)
  --force                        Re-synthesise even if a clip + eval already exist
  --dry-run                      Print the planned runs, no API calls
  --no-judge                     Skip the Sarvam 105B explanation step for bug cards
  --regrade                      Recompute evals from stored clips + transcripts (no Sarvam calls)
  --report                       Only rebuild data/reports/* from the database
  --help                         Show this help`;

export function parseArgs(argv: string[]): RunArgs {
  const args: RunArgs = {
    models: ["pro", "baseline"],
    languages: null,
    categories: null,
    limit: null,
    force: false,
    dryRun: false,
    noJudge: false,
    reportOnly: false,
    regrade: false,
    voiceOverrides: {},
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value after ${arg}`);
      return v;
    };
    switch (arg) {
      case "--model": {
        const v = value();
        if (v === "all") args.models = ["pro", "baseline"];
        else if (v === "pro" || v === "baseline") args.models = [v];
        else throw new Error(`--model expects pro, baseline or all (got ${v})`);
        break;
      }
      case "--lang":
        args.languages = value().split(",").map((s) => s.trim()).filter(Boolean);
        break;
      case "--category":
        args.categories = value().split(",").map((s) => s.trim()).filter(Boolean);
        break;
      case "--limit": {
        const n = Number.parseInt(value(), 10);
        if (!Number.isFinite(n) || n < 1) throw new Error("--limit expects a positive integer");
        args.limit = n;
        break;
      }
      case "--voice": {
        const [lang, speaker] = value().split("=");
        if (!lang?.trim() || !speaker?.trim()) throw new Error("--voice expects <lang=speaker>");
        args.voiceOverrides[lang.trim()] = speaker.trim();
        break;
      }
      case "--force":
        args.force = true;
        break;
      case "--dry-run":
        args.dryRun = true;
        break;
      case "--no-judge":
        args.noJudge = true;
        break;
      case "--report":
        args.reportOnly = true;
        break;
      case "--regrade":
        args.regrade = true;
        break;
      case "--help":
      case "-h":
        args.help = true;
        break;
      default:
        throw new Error(`Unknown argument: ${arg} (try --help)`);
    }
  }
  return args;
}
