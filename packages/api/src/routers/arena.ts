import { createHash } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  autoEvals,
  bugReports,
  models as modelsTable,
  prompts as promptsTable,
  runs as runsTable,
  votes as votesTable,
  type Database,
} from "@bulbul-arena/db";
import {
  bootstrapLeaderboard,
  DEFAULT_THRESHOLDS,
  flagRun,
  type PairOutcome,
} from "@bulbul-arena/evals";

import { publicProcedure, router } from "../index";

function clipPathFor(runId: string): string {
  return `/clips/${runId}.wav`;
}

function sha256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function avg(values: number[]): number | null {
  const finite = values.filter((v) => Number.isFinite(v));
  if (finite.length === 0) return null;
  return finite.reduce((a, b) => a + b, 0) / finite.length;
}

export async function computeScoreboard(db: Database) {
  const [prompts, runs, evals, models, bugs, allVotes] = await Promise.all([
    db.select().from(promptsTable),
    db.select().from(runsTable),
    db.select().from(autoEvals),
    db.select().from(modelsTable),
    db.select().from(bugReports),
    db.select().from(votesTable),
  ]);
  const promptById = new Map(prompts.map((p) => [p.promptId, p]));
  const evalByRun = new Map(evals.map((e) => [e.runId, e]));
  const modelIds = [...new Set(runs.map((r) => r.modelId))];
  const modelById = new Map(models.map((m) => [m.modelId, m]));

  interface ModelAgg {
    modelId: string;
    displayName: string;
    isBaseline: boolean;
    runs: number;
    avgScore: number | null;
    avgWer: number | null;
    avgCer: number | null;
    avgCriticalAcc: number | null;
    avgLatencyMs: number | null;
    numbersFailed: number;
    namesFailed: number;
    taggedRuns: number;
    p0: number;
    p1: number;
  }

  const modelAggs: ModelAgg[] = modelIds.map((modelId) => {
    const mRuns = runs.filter((r) => r.modelId === modelId);
    const mEvals = mRuns.map((r) => evalByRun.get(r.runId)).filter((e) => e !== undefined);
    let p0 = 0;
    let p1 = 0;
    for (const ev of mEvals) {
      const flagged = flagRun(
        {
          numbersOk: ev.numbersOk,
          namesOk: ev.namesOk,
          tagLeak: ev.tagLeak,
          wer: ev.wer ?? 0,
          cer: ev.cer ?? 0,
          leadingSilenceMs: ev.leadingSilenceMs ?? 0,
          clippingPct: ev.clippingPct ?? 0,
          durationDriftPct: ev.durationDriftPct,
        },
        DEFAULT_THRESHOLDS,
      );
      if (flagged.severity === "P0") p0++;
      else if (flagged.severity === "P1") p1++;
    }
    return {
      modelId,
      displayName: modelById.get(modelId)?.displayName ?? modelId,
      isBaseline: modelById.get(modelId)?.isBaseline ?? false,
      runs: mRuns.length,
      avgScore: avg(mEvals.map((e) => e.score ?? Number.NaN)),
      avgWer: avg(mEvals.map((e) => e.wer ?? Number.NaN)),
      avgCer: avg(mEvals.map((e) => e.cer ?? Number.NaN)),
      avgCriticalAcc: avg(mEvals.map((e) => e.criticalTokenAcc ?? Number.NaN)),
      avgLatencyMs: avg(mRuns.map((r) => r.latencyMs ?? Number.NaN)),
      numbersFailed: mEvals.filter((e) => e.numbersOk === false).length,
      namesFailed: mEvals.filter((e) => e.namesOk === false).length,
      taggedRuns: mEvals.filter((e) => e.tagLeak === true).length,
      p0,
      p1,
    };
  });

  const categories = [...new Set(prompts.map((p) => p.category))].sort();
  const languages = [...new Set(prompts.map((p) => p.language))].sort();

  const cell = (filterFn: (p: (typeof prompts)[number]) => boolean) =>
    Object.fromEntries(
      modelIds.map((modelId) => {
        const mEvals = runs
          .filter((r) => r.modelId === modelId && promptById.has(r.promptId))
          .filter((r) => filterFn(promptById.get(r.promptId)!))
          .map((r) => evalByRun.get(r.runId))
          .filter((e) => e !== undefined);
        return [
          modelId,
          {
            n: mEvals.length,
            avgScore: avg(mEvals.map((e) => e.score ?? Number.NaN)),
            avgWer: avg(mEvals.map((e) => e.wer ?? Number.NaN)),
          },
        ];
      }),
    );

  const byCategory = categories.map((category) => ({
    category,
    models: cell((p) => p.category === category),
  }));
  const byLanguage = languages.map((language) => ({
    language,
    models: cell((p) => p.language === language),
  }));

  const worstRuns = runs
    .map((r) => ({ run: r, ev: evalByRun.get(r.runId), prompt: promptById.get(r.promptId) }))
    .filter((x) => x.ev && x.prompt)
    .sort((a, b) => (a.ev!.score ?? 100) - (b.ev!.score ?? 100))
    .slice(0, 8)
    .map((x) => ({
      runId: x.run.runId,
      promptId: x.run.promptId,
      promptText: x.prompt!.text,
      category: x.prompt!.category,
      language: x.prompt!.language,
      modelId: x.run.modelId,
      voiceId: x.run.voiceId,
      score: x.ev!.score,
      wer: x.ev!.wer,
      cer: x.ev!.cer,
      transcript: x.ev!.transcript,
      clipPath: clipPathFor(x.run.runId),
    }));

  const p0Bugs = bugs.filter((b) => b.severity === "P0").length;
  return {
    counts: {
      prompts: prompts.length,
      promptsWithRuns: new Set(runs.map((r) => r.promptId)).size,
      runs: runs.length,
      clips: runs.length,
      languages: languages.length,
      categories: categories.length,
      bugs: bugs.length,
      p0Bugs,
      p1Bugs: bugs.length - p0Bugs,
      votes: allVotes.length,
    },
    models: modelAggs,
    byCategory,
    byLanguage,
    worstRuns,
    thresholds: DEFAULT_THRESHOLDS,
  };
}

export async function computeLeaderboard(db: Database) {
  const [votes, runs, models] = await Promise.all([
    db.select().from(votesTable),
    db.select().from(runsTable),
    db.select().from(modelsTable),
  ]);
  const runById = new Map(runs.map((r) => [r.runId, r]));
  const outcomes: PairOutcome[] = [];
  const votedPrompts = new Set<string>();
  for (const v of votes) {
    if (v.winner !== "a" && v.winner !== "b" && v.winner !== "tie") continue;
    const runA = runById.get(v.runA);
    const runB = runById.get(v.runB);
    if (!runA || !runB || runA.modelId === runB.modelId) continue;
    outcomes.push({ modelA: runA.modelId, modelB: runB.modelId, winner: v.winner });
    votedPrompts.add(v.promptId);
  }
  const rows = outcomes.length > 0 ? bootstrapLeaderboard(outcomes, { resamples: 300, seed: 42 }) : [];
  const displayByModel = new Map(models.map((m) => [m.modelId, m.displayName]));
  return {
    voteCount: outcomes.length,
    votedPrompts: votedPrompts.size,
    rows: rows.map((r) => ({
      ...r,
      displayName: displayByModel.get(r.model) ?? r.model,
    })),
  };
}

export const arenaRouter = router({
  summary: publicProcedure.query(async ({ ctx }) => computeScoreboard(ctx.db)),

  leaderboard: publicProcedure.query(async ({ ctx }) => computeLeaderboard(ctx.db)),

  bugs: publicProcedure.query(async ({ ctx }) => {
    const [bugs, prompts] = await Promise.all([
      ctx.db.select().from(bugReports),
      ctx.db.select().from(promptsTable),
    ]);
    const promptById = new Map(prompts.map((p) => [p.promptId, p]));
    const order: Record<string, number> = { P0: 0, P1: 1, P2: 2 };
    return bugs
      .sort((a, b) => (order[a.severity] ?? 9) - (order[b.severity] ?? 9) || a.bugId.localeCompare(b.bugId))
      .map((b) => ({
        ...b,
        clipPath: b.runId ? clipPathFor(b.runId) : null,
        promptText: b.promptId ? (promptById.get(b.promptId)?.text ?? null) : null,
        useCase: b.promptId ? (promptById.get(b.promptId)?.useCase ?? null) : null,
      }));
  }),

  nextPrompts: publicProcedure
    .input(z.object({ raterId: z.string().min(1).max(80) }))
    .query(async ({ ctx, input }) => {
      const [prompts, runs, votes] = await Promise.all([
        ctx.db.select().from(promptsTable),
        ctx.db.select().from(runsTable),
        ctx.db.select().from(votesTable),
      ]);
      const promptsWithBoth = prompts.filter((p) => {
        const modelSet = new Set(runs.filter((r) => r.promptId === p.promptId).map((r) => r.modelId));
        return modelSet.size >= 2;
      });
      const voteCounts = new Map<string, number>();
      const votedByRater = new Set<string>();
      for (const v of votes) {
        voteCounts.set(v.promptId, (voteCounts.get(v.promptId) ?? 0) + 1);
        if (v.raterId === input.raterId) votedByRater.add(v.promptId);
      }
      return promptsWithBoth
        .map((p) => ({
          promptId: p.promptId,
          category: p.category,
          language: p.language,
          useCase: p.useCase,
          voteCount: voteCounts.get(p.promptId) ?? 0,
          voted: votedByRater.has(p.promptId),
        }))
        .sort(
          (a, b) =>
            Number(a.voted) - Number(b.voted) || a.voteCount - b.voteCount || a.promptId.localeCompare(b.promptId),
        );
    }),

  pair: publicProcedure
    .input(z.object({ promptId: z.string(), raterId: z.string().min(1).max(80) }))
    .query(async ({ ctx, input }) => {
      const [prompt] = await ctx.db
        .select()
        .from(promptsTable)
        .where(eq(promptsTable.promptId, input.promptId))
        .limit(1);
      if (!prompt) throw new TRPCError({ code: "NOT_FOUND", message: "Prompt not found" });
      const promptRuns = await ctx.db
        .select()
        .from(runsTable)
        .where(eq(runsTable.promptId, input.promptId));
      const byModel = new Map<string, (typeof promptRuns)[number]>();
      for (const r of promptRuns.sort((a, b) => a.runId.localeCompare(b.runId))) {
        if (!byModel.has(r.modelId)) byModel.set(r.modelId, r);
      }
      const pair = [...byModel.values()];
      if (pair.length < 2) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Prompt has fewer than two model clips" });
      }
      const [first, second] = pair;
      const flip = Number.parseInt(sha256(`${input.promptId}|${input.raterId}`).slice(-1), 16) % 2 === 1;
      const a = flip ? second! : first!;
      const b = flip ? first! : second!;
      const [existing] = await ctx.db
        .select()
        .from(votesTable)
        .where(and(eq(votesTable.promptId, input.promptId), eq(votesTable.raterId, input.raterId)))
        .limit(1);
      return {
        promptId: prompt.promptId,
        text: prompt.text,
        language: prompt.language,
        category: prompt.category,
        useCase: prompt.useCase,
        a: { runId: a.runId, clipPath: clipPathFor(a.runId) },
        b: { runId: b.runId, clipPath: clipPathFor(b.runId) },
        voted: Boolean(existing),
        previousWinner: existing?.winner ?? null,
      };
    }),

  vote: publicProcedure
    .input(
      z.object({
        promptId: z.string(),
        raterId: z.string().min(1).max(80),
        runA: z.string(),
        runB: z.string(),
        winner: z.enum(["a", "b", "tie"]),
        reasonTags: z.array(z.string().max(40)).max(8).default([]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const promptRuns = await ctx.db
        .select()
        .from(runsTable)
        .where(eq(runsTable.promptId, input.promptId));
      const runA = promptRuns.find((r) => r.runId === input.runA);
      const runB = promptRuns.find((r) => r.runId === input.runB);
      if (!runA || !runB || runA.runId === runB.runId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "runA and runB must be two runs of this prompt" });
      }
      if (runA.modelId === runB.modelId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A and B must come from different models" });
      }
      const voteId = sha256(`${input.promptId}|${input.raterId}|${input.runA}|${input.runB}`).slice(0, 20);
      const row = {
        voteId,
        promptId: input.promptId,
        raterId: input.raterId,
        runA: input.runA,
        runB: input.runB,
        winner: input.winner,
        reasonTags: JSON.stringify(input.reasonTags),
        presentation: JSON.stringify({ modelA: runA.modelId, modelB: runB.modelId }),
        createdAt: new Date().toISOString(),
      };
      await ctx.db
        .insert(votesTable)
        .values(row)
        .onConflictDoUpdate({
          target: votesTable.voteId,
          set: {
            winner: row.winner,
            reasonTags: row.reasonTags,
            presentation: row.presentation,
            createdAt: row.createdAt,
          },
        });
      return {
        ok: true as const,
        reveal: {
          a: runA.modelId,
          b: runB.modelId,
          winnerModel:
            input.winner === "a" ? runA.modelId : input.winner === "b" ? runB.modelId : null,
        },
      };
    }),
});
