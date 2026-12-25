import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const models = sqliteTable("models", {
  modelId: text("model_id").primaryKey(),
  displayName: text("display_name").notNull(),
  isBaseline: integer("is_baseline", { mode: "boolean" }).notNull().default(false),
  notes: text("notes"),
});

export const prompts = sqliteTable("prompts", {
  promptId: text("prompt_id").primaryKey(),
  category: text("category").notNull(),
  language: text("language").notNull(),
  useCase: text("use_case").notNull(),
  text: text("text").notNull(),
  tagsJson: text("tags_json").notNull().default("[]"),
  criticalJson: text("critical_json").notNull().default("[]"),
  difficulty: integer("difficulty").notNull().default(1),
  notes: text("notes"),
});

export const runs = sqliteTable(
  "runs",
  {
    runId: text("run_id").primaryKey(),
    promptId: text("prompt_id")
      .notNull()
      .references(() => prompts.promptId),
    modelId: text("model_id")
      .notNull()
      .references(() => models.modelId),
    voiceId: text("voice_id").notNull(),
    paramsJson: text("params_json").notNull().default("{}"),
    audioPath: text("audio_path").notNull(),
    latencyMs: integer("latency_ms"),
    durationMs: integer("duration_ms"),
    createdAt: text("created_at").notNull(),
    status: text("status").notNull().default("ok"),
  },
  (t) => [index("runs_prompt_idx").on(t.promptId)],
);

export const autoEvals = sqliteTable("auto_evals", {
  runId: text("run_id")
    .primaryKey()
    .references(() => runs.runId),
  transcript: text("transcript"),
  wer: real("wer"),
  cer: real("cer"),
  criticalTokenAcc: real("critical_token_acc"),
  numbersOk: integer("numbers_ok", { mode: "boolean" }),
  namesOk: integer("names_ok", { mode: "boolean" }),
  tagLeak: integer("tag_leak", { mode: "boolean" }),
  leadingSilenceMs: integer("leading_silence_ms"),
  trailingSilenceMs: integer("trailing_silence_ms"),
  clippingPct: real("clipping_pct"),
  durationDriftPct: real("duration_drift_pct"),
  score: real("score"),
  detailsJson: text("details_json"),
});

export const votes = sqliteTable(
  "votes",
  {
    voteId: text("vote_id").primaryKey(),
    promptId: text("prompt_id").notNull(),
    raterId: text("rater_id").notNull(),
    runA: text("run_a").notNull(),
    runB: text("run_b").notNull(),
    winner: text("winner").notNull(),
    reasonTags: text("reason_tags").notNull().default("[]"),
    presentation: text("presentation").notNull().default("{}"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    uniqueIndex("votes_pair_rater_idx").on(t.promptId, t.raterId, t.runA, t.runB),
    index("votes_prompt_idx").on(t.promptId),
  ],
);

export const mosRatings = sqliteTable("mos_ratings", {
  ratingId: text("rating_id").primaryKey(),
  runId: text("run_id").notNull(),
  raterId: text("rater_id").notNull(),
  naturalness: integer("naturalness"),
  intelligibility: integer("intelligibility"),
  emotionMatch: integer("emotion_match"),
  comment: text("comment"),
  createdAt: text("created_at").notNull(),
});

export const bugReports = sqliteTable(
  "bug_reports",
  {
    bugId: text("bug_id").primaryKey(),
    title: text("title").notNull(),
    severity: text("severity").notNull(),
    category: text("category"),
    language: text("language"),
    promptId: text("prompt_id"),
    runId: text("run_id"),
    expected: text("expected"),
    actual: text("actual"),
    suggestedFix: text("suggested_fix"),
    status: text("status").notNull().default("open"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("bugs_severity_idx").on(t.severity)],
);

export type Model = typeof models.$inferSelect;
export type NewModel = typeof models.$inferInsert;
export type Prompt = typeof prompts.$inferSelect;
export type NewPrompt = typeof prompts.$inferInsert;
export type Run = typeof runs.$inferSelect;
export type NewRun = typeof runs.$inferInsert;
export type AutoEval = typeof autoEvals.$inferSelect;
export type NewAutoEval = typeof autoEvals.$inferInsert;
export type Vote = typeof votes.$inferSelect;
export type NewVote = typeof votes.$inferInsert;
export type MosRating = typeof mosRatings.$inferSelect;
export type NewMosRating = typeof mosRatings.$inferInsert;
export type BugReport = typeof bugReports.$inferSelect;
export type NewBugReport = typeof bugReports.$inferInsert;
