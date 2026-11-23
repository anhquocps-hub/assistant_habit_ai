/**
 * Phase 0 AI check (docs/05 §3): run the roadmap prompt on the sample goals and write a review sheet.
 *
 * Usage:
 *   npm run eval:roadmap -- --dry-run              # print prompts, no API call, no cost
 *   npm run eval:roadmap                           # all goals
 *   npm run eval:roadmap -- --only ielts-7,react   # some goals
 *   npm run eval:roadmap -- --effort high          # Claude only: low | medium (default) | high
 *
 * Provider comes from env (.env.local, then .env): see src/ai/providers/from-env.ts.
 * Default is OpenAI-compatible: OPENAI_API_KEY, OPENAI_BASE_URL (third-party gateway), OPENAI_MODEL.
 * Optional cost display: EVAL_PRICE_INPUT_PER_MTOK, EVAL_PRICE_OUTPUT_PER_MTOK (USD per 1M tokens).
 *
 * Output: eval-results/<timestamp>/  -> one JSON per goal + summary.md (fill in the manual columns).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { z } from "zod";
import {
  ROADMAP_PROMPT_VERSION,
  ROADMAP_SYSTEM_PROMPT,
  buildRoadmapUserMessage,
  type RoadmapPromptInput,
} from "../prompts/roadmap.v2";
import { providerFromEnv } from "../src/ai/providers/from-env";
import { generateRoadmap, usableWeeklyMinutes, type RoadmapResult } from "../src/ai/roadmap";
import { daysBetween } from "../src/lib/time";

config({ path: [".env.local", ".env"], quiet: true });

// Prices differ per gateway and model, so they come from env. Unset -> cost shown as "?".
const PRICE_INPUT_PER_MTOK = Number(process.env.EVAL_PRICE_INPUT_PER_MTOK) || null;
const PRICE_OUTPUT_PER_MTOK = Number(process.env.EVAL_PRICE_OUTPUT_PER_MTOK) || null;

function formatUsd(usd: number | null): string {
  return usd == null ? "?" : `$${usd.toFixed(3)}`;
}

const FixtureSchema = z.object({
  today: z.string(),
  goals: z.array(
    z.object({
      id: z.string(),
      goalTitle: z.string(),
      deadline: z.string(),
      currentLevel: z.string().nullable(),
      weeklyMinutesForGoal: z.number().int().nonnegative(),
      constraints: z.string().nullable(),
    }),
  ),
});

function parseArgs(argv: string[]) {
  const args = {
    dryRun: false,
    only: null as string[] | null,
    effort: "medium" as "low" | "medium" | "high",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dry-run") args.dryRun = true;
    else if (a === "--only") args.only = (argv[++i] ?? "").split(",").filter(Boolean);
    else if (a === "--effort") {
      const e = argv[++i];
      if (e !== "low" && e !== "medium" && e !== "high")
        throw new Error("--effort must be low|medium|high");
      args.effort = e;
    }
  }
  return args;
}

function toInput(
  goal: z.infer<typeof FixtureSchema>["goals"][number],
  today: string,
): RoadmapPromptInput {
  return {
    goalTitle: goal.goalTitle,
    deadline: goal.deadline,
    today,
    daysLeft: daysBetween(today, goal.deadline),
    currentLevel: goal.currentLevel,
    weeklyMinutesForGoal: goal.weeklyMinutesForGoal,
    constraints: goal.constraints,
    weeksToPlan: 2,
  };
}

function usageOf(result: RoadmapResult) {
  let input = 0;
  let output = 0;
  for (const a of result.attempts) {
    input += a.usage?.inputTokens ?? 0;
    output += a.usage?.outputTokens ?? 0;
  }
  const usd =
    PRICE_INPUT_PER_MTOK != null && PRICE_OUTPUT_PER_MTOK != null
      ? (input * PRICE_INPUT_PER_MTOK + output * PRICE_OUTPUT_PER_MTOK) / 1_000_000
      : null;
  return { input, output, usd };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const fixture = FixtureSchema.parse(
    JSON.parse(readFileSync("tests/fixtures/goals/goals.json", "utf8")),
  );
  const goals = args.only ? fixture.goals.filter((g) => args.only!.includes(g.id)) : fixture.goals;
  if (goals.length === 0) throw new Error("No goals selected");

  if (args.dryRun) {
    console.log(`=== SYSTEM (${ROADMAP_PROMPT_VERSION}) ===\n${ROADMAP_SYSTEM_PROMPT}\n`);
    for (const g of goals)
      console.log(`=== USER: ${g.id} ===\n${buildRoadmapUserMessage(toInput(g, fixture.today))}\n`);
    return;
  }

  const provider = providerFromEnv();
  console.log(`Provider: ${provider.id} · model: ${provider.model}`);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.join("eval-results", stamp);
  mkdirSync(outDir, { recursive: true });

  const rows: string[] = [];
  const details: string[] = [];
  let totalIn = 0;
  let totalOut = 0;
  let totalUsd: number | null = PRICE_INPUT_PER_MTOK != null ? 0 : null;

  for (const goal of goals) {
    process.stdout.write(`- ${goal.id} ... `);
    const started = Date.now();
    const input = toInput(goal, fixture.today);
    const result = await generateRoadmap(provider, input, { effort: args.effort });
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    const usage = usageOf(result);
    totalIn += usage.input;
    totalOut += usage.output;
    if (totalUsd != null && usage.usd != null) totalUsd += usage.usd;
    const tokens = `${usage.input}/${usage.output}`;
    writeFileSync(path.join(outDir, `${goal.id}.json`), JSON.stringify({ input, result }, null, 2));

    if (!result.ok) {
      const detail = result.attempts.at(-1)?.detail;
      console.log(`LỖI ${result.error} (${seconds}s)${detail ? `\n    ${detail}` : ""}`);
      rows.push(
        `| ${goal.id} | lỗi: ${result.error} | | | | ${seconds}s | ${tokens} | ${formatUsd(usage.usd)} | | | | |`,
      );
      continue;
    }

    const r = result.roadmap;
    const minutes = r.tasks.reduce((s, t) => s + t.minutes, 0);
    console.log(
      `${r.tasks.length} việc, ${result.issues.length} cảnh báo, ${result.feasibility.status} (${seconds}s)`,
    );
    rows.push(
      `| ${goal.id} | ${r.tasks.length} | ${minutes} | ${result.issues.length} | ${result.feasibility.status} | ${seconds}s | ${tokens} | ${formatUsd(usage.usd)} | | | | |`,
    );
    details.push(
      [
        `### ${goal.id} · ${goal.goalTitle}`,
        `Còn ${input.daysLeft} ngày · rảnh ${input.weeklyMinutesForGoal} phút/tuần, dùng ${usableWeeklyMinutes(input.weeklyMinutesForGoal)} · trình độ: ${goal.currentLevel ?? "chưa rõ"}`,
        "",
        ...r.tasks.map((t, i) => `${i + 1}. [Tuần ${t.week}] ${t.title} · ${t.minutes} phút`),
        "",
        "**Giai đoạn sau:** " +
          (r.later_phases.map((p) => `${p.title} (${p.estimated_minutes} phút)`).join("; ") ||
            "không có"),
        "**Giả định:** " + (r.assumptions.join("; ") || "không có"),
        `**Khả thi:** ${result.feasibility.status} · cần ${result.feasibility.requiredMinutes} / có ${result.feasibility.capacityMinutes} phút`,
        "**Cảnh báo tự động:** " + (result.issues.map((i) => i.message).join("; ") || "không có"),
        "",
      ].join("\n"),
    );
  }

  const summary = [
    `# Đánh giá lộ trình AI · ${ROADMAP_PROMPT_VERSION}`,
    "",
    `Chạy lúc ${new Date().toISOString()} · ${provider.id} · model ${provider.model}${provider.id === "anthropic" ? ` · effort ${args.effort}` : ""} · ${goals.length} mục tiêu · token vào/ra ${totalIn}/${totalOut} · chi phí ước tính ${formatUsd(totalUsd)}`,
    "",
    "## Bảng chấm",
    "",
    "Bốn cột cuối do người chấm điền: **C** (việc cụ thể, làm được trong một buổi), **P** (số phút hợp lý), **T** (thứ tự đúng), **D** (dùng được không cần sửa nhiều). Điền ✓ hoặc ✗.",
    "Cổng quyết định: nếu dưới khoảng 5 trong 10 lộ trình có D = ✓ sau vài lần chỉnh prompt, dừng lại xem xét (docs/05 §3).",
    "",
    "| Mục tiêu | Số việc | Tổng phút | Cảnh báo | Khả thi | Thời gian | Token vào/ra | Chi phí | C | P | T | D |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows,
    "",
    "## Chi tiết",
    "",
    ...details,
  ].join("\n");

  writeFileSync(path.join(outDir, "summary.md"), summary);
  console.log(
    `\nXong. Token vào/ra ${totalIn}/${totalOut}, chi phí ước tính ${formatUsd(totalUsd)}. Bảng chấm: ${path.join(outDir, "summary.md")}`,
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
