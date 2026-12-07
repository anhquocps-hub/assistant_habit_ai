/**
 * Chat AI eval (giaidoan-chat-ai-2 §7): run the chat prompt on the cases in
 * tests/fixtures/chat/cases.json and grade every answer in code (src/chat/eval/grade.ts).
 *
 *   npm run eval:chat                          # all cases, 3 runs each, current prompt
 *   npm run eval:chat -- --prompt v1           # an older prompt (to compare)
 *   npm run eval:chat -- --only move-block,habit-days --repeat 1
 *   npm run eval:chat -- --group injection
 *   npm run eval:chat -- --update-baseline     # save this run as the new baseline (read it first!)
 *   npm run eval:chat -- --dry-run             # check the cases, print one prompt, no API call
 *
 * Options: --repeat N (3), --concurrency N (2), --min-pass 0.9 (exit 1 below it).
 * Provider from env (.env.local, then .env): see src/ai/providers/from-env.ts.
 * Output: eval-results/chat-<time>/summary.md and results.json (git-ignored).
 *
 * Gateway errors (429, 5xx, timeout) are retried twice, then counted apart as "infra": they say
 * nothing about the prompt. A wrong key or no credit stops the run.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import * as v1 from "../prompts/chat.v1";
import * as v2 from "../prompts/chat.v2";
import type { ChatOutput } from "../src/ai/chat-schema";
import { providerFromEnv } from "../src/ai/providers/from-env";
import type { LlmErrorKind, LlmUsage } from "../src/ai/providers/types";
import { askChat } from "../src/chat/ask";
import { renderChatContext } from "../src/chat/context";
import { EVAL_GROUPS, parseCases, type EvalCase } from "../src/chat/eval/cases";
import { fixture } from "../src/chat/eval/fixtures";
import { grade } from "../src/chat/eval/grade";

config({ path: [".env.local", ".env"], quiet: true });

const PROMPTS = { v1, v2 } as const;
const CASES_FILE = "tests/fixtures/chat/cases.json";
const BASELINE_FILE = "tests/fixtures/chat/baseline.json";
// Tuesday 08/12/2026, 21:05 in Vietnam.
const DATE_KEY = "2026-12-08";
const MINUTE = 21 * 60 + 5;
const INFRA: LlmErrorKind[] = ["rate_limited", "overloaded", "timeout", "unknown"];
const FATAL: LlmErrorKind[] = ["invalid_key", "no_credit"];

type Status = "solid" | "flaky" | "fail" | "infra";
const RANK: Record<Status, number> = { solid: 2, flaky: 1, fail: 0, infra: -1 };
const STATUS_TEXT: Record<Status, string> = {
  solid: "chắc",
  flaky: "chập chờn",
  fail: "trượt",
  infra: "lỗi hạ tầng",
};

interface Run {
  verdict: "pass" | "fail" | "infra";
  reasons: string[];
  reply: string;
  ops: string;
  ms: number;
  usage?: LlmUsage;
}

interface Baseline {
  promptVersion: string;
  model: string;
  date: string;
  repeat: number;
  score: number;
  cases: Record<string, Status>;
}

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function promptFor(version: keyof typeof PROMPTS, c: EvalCase): string {
  return PROMPTS[version].buildChatUserMessage({
    context: renderChatContext({
      setup: fixture(c.setup),
      dateKey: DATE_KEY,
      minuteOfDay: MINUTE,
      today: null,
    }),
    history: c.history,
    message: c.message,
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runOnce(
  version: keyof typeof PROMPTS,
  provider: ReturnType<typeof providerFromEnv>,
  c: EvalCase,
): Promise<Run> {
  const prompt = promptFor(version, c);
  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    const r = await askChat({ provider }, prompt, 90_000, PROMPTS[version].CHAT_SYSTEM_PROMPT);
    const ms = Date.now() - started;
    if (r.ok) {
      const g = grade(c, r.data as ChatOutput, fixture(c.setup));
      return {
        verdict: g.pass ? "pass" : "fail",
        reasons: g.reasons,
        reply: r.data.reply,
        ops: r.data.ops.map((o) => `${o.op} ${o.ref ?? ""}`.trim()).join("; ") || "—",
        ms,
        usage: r.usage,
      };
    }
    if (FATAL.includes(r.error)) throw new Error(`Dừng: ${r.error} (kiểm tra key hoặc hạn mức)`);
    if (INFRA.includes(r.error) && attempt < 2) {
      await sleep(5_000);
      continue;
    }
    const infra = INFRA.includes(r.error);
    return {
      verdict: infra ? "infra" : "fail",
      reasons: [`lỗi AI ${r.error}`],
      reply: "",
      ops: "",
      ms,
      usage: r.usage,
    };
  }
}

function statusOf(runs: Run[]): Status {
  const scored = runs.filter((r) => r.verdict !== "infra");
  if (scored.length === 0) return "infra";
  const passed = scored.filter((r) => r.verdict === "pass").length;
  return passed === scored.length ? "solid" : passed === 0 ? "fail" : "flaky";
}

async function pool<T>(jobs: (() => Promise<T>)[], size: number): Promise<T[]> {
  const results: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        results[i] = await jobs[i]!();
      }
    }),
  );
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const version = (arg(args, "--prompt") ?? "v2") as keyof typeof PROMPTS;
  if (!(version in PROMPTS))
    throw new Error(`--prompt phải là ${Object.keys(PROMPTS).join(" hoặc ")}`);
  const repeat = Number(arg(args, "--repeat") ?? 3);
  const concurrency = Number(arg(args, "--concurrency") ?? 2);
  const minPass = Number(arg(args, "--min-pass") ?? 0.9);
  const only = arg(args, "--only")?.split(",");
  const group = arg(args, "--group");
  if (group && !(EVAL_GROUPS as readonly string[]).includes(group)) {
    throw new Error(`--group phải là một trong: ${EVAL_GROUPS.join(", ")}`);
  }

  const cases = parseCases(JSON.parse(readFileSync(CASES_FILE, "utf8"))).filter(
    (c) => (!only || only.includes(c.id)) && (!group || c.group === group),
  );
  if (cases.length === 0) throw new Error("Không có ca nào khớp bộ lọc");

  if (args.includes("--dry-run")) {
    console.log(`${cases.length} ca đọc được. Prompt của ca "${cases[0]!.id}":\n`);
    console.log(promptFor(version, cases[0]!));
    return;
  }

  const provider = providerFromEnv();
  const promptVersion = PROMPTS[version].CHAT_PROMPT_VERSION;
  console.log(
    `Eval ${promptVersion}, model ${provider.model}, ${cases.length} ca × ${repeat} lần, song song ${concurrency}\n`,
  );

  const jobs = cases.flatMap((c) =>
    Array.from({ length: repeat }, () => async () => {
      const r = await runOnce(version, provider, c);
      const mark = r.verdict === "pass" ? "✓" : r.verdict === "infra" ? "·" : "✗";
      console.log(
        `${mark} ${c.id} (${r.ms} ms)${r.verdict === "fail" ? ` ${r.reasons.join("; ")}` : ""}`,
      );
      return { id: c.id, run: r };
    }),
  );
  const done = await pool(jobs, concurrency);
  const runsOf = (id: string) => done.filter((d) => d.id === id).map((d) => d.run);

  const results = cases.map((c) => ({ c, runs: runsOf(c.id), status: statusOf(runsOf(c.id)) }));
  const allRuns = results.flatMap((r) => r.runs);
  const scoredRuns = allRuns.filter((r) => r.verdict !== "infra");
  const score = scoredRuns.length
    ? scoredRuns.filter((r) => r.verdict === "pass").length / scoredRuns.length
    : 0;
  const count = (s: Status) => results.filter((r) => r.status === s).length;

  const baseline: Baseline | null = existsSync(BASELINE_FILE)
    ? (JSON.parse(readFileSync(BASELINE_FILE, "utf8")) as Baseline)
    : null;

  // Summary.
  const lines: string[] = [];
  lines.push(
    `# Eval chat ${promptVersion} (model ${provider.model}), ${cases.length} ca × ${repeat} lần`,
  );
  lines.push("");
  lines.push(
    `Điểm: ${Math.round(score * 100)}% lượt đạt. Ca: ${count("solid")} chắc, ${count("flaky")} chập chờn, ${count("fail")} trượt` +
      (count("infra") ? `, ${count("infra")} chỉ toàn lỗi hạ tầng` : ""),
  );
  if (baseline) {
    lines.push(
      `Mốc ${baseline.promptVersion} (${baseline.model}, ${baseline.date}): ${Math.round(baseline.score * 100)}%`,
    );
  }
  lines.push(
    `Lỗi hạ tầng: ${allRuns.filter((r) => r.verdict === "infra").length} lượt (đã loại khỏi điểm)`,
  );

  lines.push("", "## Theo nhóm", "", "| Nhóm | Chắc | Mốc |", "|---|---|---|");
  for (const g of EVAL_GROUPS) {
    const own = results.filter((r) => r.c.group === g);
    if (own.length === 0) continue;
    const solid = own.filter((r) => r.status === "solid").length;
    const base = baseline ? own.filter((r) => baseline.cases[r.c.id] === "solid").length : null;
    const arrow = base == null ? "" : solid > base ? " ↑" : solid < base ? " ↓ TỤT" : "";
    lines.push(`| ${g} | ${solid}/${own.length} | ${base ?? "—"}/${own.length}${arrow} |`);
  }

  if (baseline) {
    const worse = results.filter((r) => {
      const b = baseline.cases[r.c.id];
      return b && b !== "infra" && r.status !== "infra" && RANK[r.status] < RANK[b];
    });
    const better = results.filter((r) => {
      const b = baseline.cases[r.c.id];
      return b && b !== "infra" && r.status !== "infra" && RANK[r.status] > RANK[b];
    });
    const fresh = results.filter((r) => !baseline.cases[r.c.id]);
    lines.push("", "## So với mốc");
    lines.push(worse.length ? "" : "\nKhông ca nào tụt.");
    for (const r of worse) {
      const why = r.runs.find((x) => x.verdict === "fail")?.reasons.join("; ") ?? "";
      lines.push(
        `- TỤT ${r.c.id} "${r.c.message}": ${STATUS_TEXT[baseline.cases[r.c.id]!]} → ${STATUS_TEXT[r.status]} (${why})`,
      );
    }
    for (const r of better) {
      lines.push(
        `- tốt lên ${r.c.id}: ${STATUS_TEXT[baseline.cases[r.c.id]!]} → ${STATUS_TEXT[r.status]}`,
      );
    }
    if (fresh.length)
      lines.push(`- ca mới chưa có trong mốc: ${fresh.map((r) => r.c.id).join(", ")}`);
  }

  const withUsage = scoredRuns.filter((r) => r.usage);
  if (withUsage.length) {
    const avg = (f: (u: LlmUsage) => number) =>
      Math.round(withUsage.reduce((s, r) => s + f(r.usage!), 0) / withUsage.length);
    lines.push(
      "",
      `Token trung bình mỗi lượt: vào ${avg((u) => u.inputTokens)}, ra ${avg((u) => u.outputTokens)}, đọc từ cache ${avg((u) => u.cacheReadTokens ?? 0)}`,
    );
  }

  const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");
  lines.push(
    "",
    "## Từng ca",
    "",
    "| Ca | Nhóm | Tin nhắn | Kết quả | Lý do (lượt trượt đầu tiên) |",
    "|---|---|---|---|---|",
  );
  for (const r of results) {
    const why = r.runs.find((x) => x.verdict === "fail")?.reasons.join("; ") ?? "";
    lines.push(
      `| ${r.c.id} | ${r.c.group} | ${cell(r.c.message)} | ${STATUS_TEXT[r.status]} | ${cell(why)} |`,
    );
  }

  const review = results.filter((r) => r.c.review || r.c.expect.kind === "ask");
  if (review.length) {
    lines.push("", "## Cần người đọc (câu trả lời có tự nhiên, đúng ý không?)", "");
    for (const r of review) {
      const sample = r.runs.find((x) => x.reply)?.reply ?? "";
      lines.push(`- **${r.c.id}** "${r.c.message}" → ${cell(sample)}`);
    }
  }

  const summary = lines.join("\n");
  const dir = path.join("eval-results", `chat-${new Date().toISOString().replaceAll(":", "-")}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "summary.md"), summary);
  writeFileSync(
    path.join(dir, "results.json"),
    JSON.stringify(
      {
        promptVersion,
        model: provider.model,
        date: new Date().toISOString(),
        repeat,
        score,
        cases: results.map((r) => ({
          id: r.c.id,
          group: r.c.group,
          status: r.status,
          runs: r.runs,
        })),
      },
      null,
      2,
    ),
  );
  console.log(`\n${summary.split("\n## Từng ca")[0]}`);
  console.log(`\nKết quả đầy đủ: ${path.join(dir, "summary.md")}`);

  if (args.includes("--update-baseline")) {
    if (only || group) throw new Error("Chỉ cập nhật mốc khi chạy đủ mọi ca (bỏ --only, --group)");
    const next: Baseline = {
      promptVersion,
      model: provider.model,
      date: new Date().toISOString().slice(0, 10),
      repeat,
      score,
      cases: Object.fromEntries(results.map((r) => [r.c.id, r.status])),
    };
    writeFileSync(BASELINE_FILE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`Đã lưu mốc mới: ${BASELINE_FILE}`);
  }

  if (score < minPass) {
    console.log(`\nDƯỚI NGƯỠNG: ${Math.round(score * 100)}% < ${Math.round(minPass * 100)}%`);
    process.exit(1);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
