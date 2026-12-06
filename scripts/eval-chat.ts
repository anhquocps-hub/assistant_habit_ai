/**
 * Chat AI check (giaidoan-chat-ai §4 step 10): run the chat prompt on sample messages against a
 * sample user (src/chat/test-fixtures.ts) and check which changes the AI proposes.
 *
 * Usage:
 *   npm run eval:chat -- --dry-run          # print one prompt, no API call
 *   npm run eval:chat                       # all cases
 *   npm run eval:chat -- --only move-block  # some cases (comma separated ids)
 *
 * Provider comes from env (.env.local, then .env): see src/ai/providers/from-env.ts.
 * Output: eval-results/chat-<timestamp>/summary.md
 *
 * Automatic check: "reply"/"ask" cases must propose nothing; other cases must propose exactly the
 * expected op kinds and refs (any order) and pass applyOps. "ask" cases also need a human look:
 * the reply should be a short question.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import { z } from "zod";
import { CHAT_PROMPT_VERSION, buildChatUserMessage } from "../prompts/chat.v1";
import { providerFromEnv } from "../src/ai/providers/from-env";
import { applyOps } from "../src/chat/apply-ops";
import { askChat } from "../src/chat/ask";
import { renderChatContext } from "../src/chat/context";
import { sampleSetup } from "../src/chat/test-fixtures";

config({ path: [".env.local", ".env"], quiet: true });

const CaseSchema = z.object({
  id: z.string(),
  message: z.string(),
  expect: z.union([
    z.enum(["reply", "ask"]),
    z.array(z.object({ op: z.string(), ref: z.string().optional() })),
  ]),
});
type Case = z.infer<typeof CaseSchema>;

// Tuesday 08/12/2026, 21:05 in Vietnam.
const DATE_KEY = "2026-12-08";
const MINUTE = 21 * 60 + 5;

function promptFor(message: string): string {
  const setup = sampleSetup();
  return buildChatUserMessage({
    context: renderChatContext({ setup, dateKey: DATE_KEY, minuteOfDay: MINUTE, today: null }),
    history: [],
    message,
  });
}

function judge(c: Case, ops: { op: string; ref: string | null }[], applied: string): string {
  if (c.expect === "reply" || c.expect === "ask") return ops.length === 0 ? "ĐẠT" : "SAI";
  if (applied !== "ok") return "SAI";
  const kinds = (list: { op: string }[]) => JSON.stringify(list.map((o) => o.op).sort());
  if (kinds(ops) !== kinds(c.expect)) return "SAI";
  // Refs are only checked where the case gives one.
  const refsOk = c.expect.every(
    (e) => !e.ref || ops.some((o) => o.op === e.op && (o.ref ?? "").toUpperCase() === e.ref),
  );
  return refsOk ? "ĐẠT" : "SAI";
}

async function main() {
  const args = process.argv.slice(2);
  const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.split(",") : null;
  const cases = z
    .array(CaseSchema)
    .parse(JSON.parse(readFileSync("tests/fixtures/chat/cases.json", "utf8")))
    .filter((c) => !only || only.includes(c.id));

  if (args.includes("--dry-run")) {
    console.log(promptFor(cases[0]?.message ?? "xin chào"));
    return;
  }

  const provider = providerFromEnv();
  const rows: string[] = [];
  let pass = 0;
  for (const c of cases) {
    const started = Date.now();
    const result = await askChat({ provider }, promptFor(c.message), 90_000);
    const ms = Date.now() - started;
    if (!result.ok) {
      rows.push(`| ${c.id} | ${c.message} | LỖI ${result.error} | | | SAI | ${ms} |`);
      console.log(`${c.id}: error ${result.error} ${result.detail ?? ""}`);
      continue;
    }
    const { reply, ops } = result.data;
    const applied = applyOps(sampleSetup(), ops);
    const appliedText = applied.ok ? "ok" : `${applied.error} ${applied.detail}`;
    const verdict = judge(c, ops, applied.ok ? "ok" : appliedText);
    if (verdict === "ĐẠT") pass++;
    const opsText = ops.map((o) => `${o.op} ${o.ref ?? ""}`.trim()).join("; ") || "—";
    const preview = applied.ok ? applied.lines.join("; ") : appliedText;
    const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("\n", " ");
    rows.push(
      `| ${c.id} | ${cell(c.message)} | ${cell(reply)} | ${cell(opsText)} | ${cell(preview)} | ${verdict} | ${ms} |`,
    );
    console.log(`${c.id}: ${verdict} (${ms} ms) ${opsText}`);
  }

  const dir = path.join("eval-results", `chat-${new Date().toISOString().replaceAll(":", "-")}`);
  mkdirSync(dir, { recursive: true });
  const summary = [
    `# Đánh giá chat AI (${CHAT_PROMPT_VERSION}, model ${provider.model})`,
    "",
    `Đạt tự động: ${pass}/${cases.length}. Các ca "ask" cần đọc lại: câu trả lời phải là câu hỏi lại ngắn.`,
    "",
    "| Ca | Tin nhắn | Trả lời | Ops | Xem trước | Kết quả | ms |",
    "|---|---|---|---|---|---|---|",
    ...rows,
  ].join("\n");
  writeFileSync(path.join(dir, "summary.md"), summary);
  console.log(`\n${pass}/${cases.length} đạt. Kết quả: ${path.join(dir, "summary.md")}`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
