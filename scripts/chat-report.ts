/**
 * Chat trace report (giaidoan-chat-ai-2 §6.5). Reads chat_traces (codes, numbers and timings only,
 * no text) and prints totals. Owner only: uses DATABASE_URL.
 *
 *   npm run chat:report                 # last 7 days
 *   npm run chat:report -- --days 30
 */
import { config } from "dotenv";
import { gte } from "drizzle-orm";
import { getDb } from "../src/db/client";
import { chatTraces } from "../src/db/schema";

config({ path: [".env.local", ".env"], quiet: true });

type Row = typeof chatTraces.$inferSelect;
interface Step {
  s: string;
  ms: number;
  ok: boolean;
  code?: string;
}

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : "—");
const sec = (ms: number | undefined) => (ms == null ? "—" : `${(ms / 1000).toFixed(1)}s`);

function quantile(values: number[], q: number): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function countBy<T>(items: T[], key: (t: T) => string | null): [string, number][] {
  const m = new Map<string, number>();
  for (const it of items) {
    const k = key(it);
    if (k != null) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

const list = (pairs: [string, number][]) => pairs.map(([k, n]) => `${k} ${n}`).join(", ") || "—";
const stepMs = (t: Row, name: string) => (t.steps as Step[]).find((s) => s.s === name)?.ms;

function report(rows: Row[], days: number): string {
  const out: string[] = [];
  const msgs = rows.filter((t) => t.kind === "message");
  const presses = rows.filter((t) => t.kind === "press");
  const cmds = rows.filter((t) => t.kind === "command");
  const users = new Set(rows.map((t) => t.userId).filter(Boolean)).size;

  out.push(
    `Chat ${days} ngày qua: ${msgs.length} tin nhắn, ${presses.length} lần bấm nút, ${cmds.length} lệnh, ${users} người dùng`,
  );

  // Funnel.
  const by = (o: string) => msgs.filter((t) => t.outcome === o);
  const proposals = by("proposal");
  const pressOf = new Map(presses.filter((p) => p.parentId).map((p) => [p.parentId!, p]));
  const pressed = (o: string) => proposals.filter((p) => pressOf.get(p.id)?.outcome === o).length;
  const untouched = proposals.filter((p) => !pressOf.has(p.id)).length;
  out.push("", "Phễu");
  out.push(`  tin nhắn            ${msgs.length}`);
  out.push(
    `  ├─ trả lời          ${by("reply").length}  (${pct(by("reply").length, msgs.length)})`,
  );
  out.push(`  ├─ đề xuất          ${proposals.length}  (${pct(proposals.length, msgs.length)})`);
  out.push(
    `  │   ├─ Áp dụng       ${pressed("applied")}  (${pct(pressed("applied"), proposals.length)} của đề xuất)`,
  );
  out.push(
    `  │   ├─ Hủy           ${pressed("cancelled")}  (${pct(pressed("cancelled"), proposals.length)})`,
  );
  out.push(`  │   ├─ dữ liệu cũ    ${pressed("stale")}`);
  out.push(`  │   ├─ lưu lỗi       ${pressed("failed")}`);
  out.push(`  │   ├─ bấm khi hết hạn ${pressed("expired")}`);
  out.push(`  │   └─ chưa bấm      ${untouched}`);
  out.push(`  ├─ không đổi gì     ${by("noop").length}`);
  out.push(
    `  ├─ không hợp lệ     ${by("invalid").length}  (${list(countBy(by("invalid"), (t) => t.errorCode))})`,
  );
  out.push(
    `  ├─ lỗi AI           ${by("ai_error").length}  (${list(countBy(by("ai_error"), (t) => t.errorCode))})`,
  );
  out.push(
    `  └─ khác             ${list(
      countBy(
        msgs.filter(
          (t) => !["reply", "proposal", "noop", "invalid", "ai_error"].includes(t.outcome),
        ),
        (t) => t.outcome,
      ),
    )}`,
  );

  // Timing.
  const withAi = msgs.filter((t) => stepMs(t, "ai") != null);
  const ai = withAi.map((t) => stepMs(t, "ai")!);
  const total = withAi.map((t) => t.totalMs);
  const save = presses.map((t) => stepMs(t, "save")).filter((x): x is number => x != null);
  out.push("", "Thời gian (p50 / p95)");
  out.push(`  gọi AI   ${sec(quantile(ai, 0.5))} / ${sec(quantile(ai, 0.95))}`);
  out.push(`  cả tin   ${sec(quantile(total, 0.5))} / ${sec(quantile(total, 0.95))}`);
  out.push(`  lưu      ${sec(quantile(save, 0.5))} / ${sec(quantile(save, 0.95))}`);
  const slow = withAi.filter((t) => t.totalMs > 40_000).length;
  if (slow) out.push(`  ${slow} tin gần chạm giới hạn 45 giây`);

  // Op kinds: how often each kind's proposals get cancelled.
  out.push("", "Theo loại thao tác (đề xuất → Áp dụng / Hủy)");
  const kinds = new Map<string, { n: number; applied: number; cancelled: number }>();
  for (const p of proposals) {
    const outcome = pressOf.get(p.id)?.outcome;
    for (const k of p.opKinds) {
      const e = kinds.get(k) ?? { n: 0, applied: 0, cancelled: 0 };
      e.n++;
      if (outcome === "applied") e.applied++;
      if (outcome === "cancelled") e.cancelled++;
      kinds.set(k, e);
    }
  }
  const kindRows = [...kinds.entries()].sort((a, b) => b[1].n - a[1].n);
  if (kindRows.length === 0) out.push("  —");
  for (const [k, e] of kindRows) {
    const flag = e.n >= 5 && e.cancelled / e.n >= 0.3 ? "   ← cần xem lại" : "";
    out.push(
      `  ${k.padEnd(14)} ${String(e.n).padStart(3)} đề xuất, Áp dụng ${pct(e.applied, e.n)}, Hủy ${pct(e.cancelled, e.n)}${flag}`,
    );
  }

  // Providers.
  out.push("", "Theo loại provider");
  for (const [prov] of countBy(msgs, (t) => t.provider)) {
    const own = withAi.filter((t) => t.provider === prov);
    const errors = own.filter((t) => t.outcome === "ai_error").length;
    const retried = own.filter((t) => (t.aiAttempts ?? 1) > 1).length;
    out.push(
      `  ${prov.padEnd(15)} ${own.length} lần gọi, lỗi ${pct(errors, own.length)}, phải thử lại ${retried}, p50 ${sec(
        quantile(
          own.map((t) => stepMs(t, "ai")!),
          0.5,
        ),
      )}`,
    );
  }

  // Tokens.
  const tok = withAi.filter((t) => t.tokensIn != null);
  if (tok.length) {
    const avg = (f: (t: Row) => number) =>
      Math.round(tok.reduce((s, t) => s + f(t), 0) / tok.length);
    const inSum = tok.reduce((s, t) => s + (t.tokensIn ?? 0), 0);
    const cacheSum = tok.reduce((s, t) => s + (t.tokensCacheRead ?? 0), 0);
    out.push(
      "",
      `Token trung bình mỗi lần gọi: vào ${avg((t) => t.tokensIn ?? 0)}, ra ${avg((t) => t.tokensOut ?? 0)}, đọc từ cache ${pct(cacheSum, inSum)}`,
    );
  }

  // Prompt versions.
  out.push("", "Theo phiên bản prompt");
  for (const [v, n] of countBy(withAi, (t) => t.promptVersion)) {
    const own = withAi.filter((t) => t.promptVersion === v);
    const props = own.filter((t) => t.outcome === "proposal");
    const applied = props.filter((p) => pressOf.get(p.id)?.outcome === "applied").length;
    const invalid = own.filter((t) => t.outcome === "invalid").length;
    out.push(
      `  ${v}: ${n} tin, không hợp lệ ${pct(invalid, n)}, đề xuất được Áp dụng ${pct(applied, props.length)}`,
    );
  }

  const failed = rows.filter((t) => t.outcome === "failed");
  if (failed.length) {
    out.push(
      "",
      `Lỗi chưa lường trước: ${failed.length} (${list(countBy(failed, (t) => t.errorCode))})`,
    );
    out.push(
      `  id để tìm trong log Vercel: ${failed
        .slice(-5)
        .map((t) => t.id)
        .join(", ")}`,
    );
  }
  return out.join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf("--days");
  const days = i >= 0 ? Number(args[i + 1]) : 7;
  if (!Number.isFinite(days) || days <= 0) throw new Error("--days phải là số dương");
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await getDb().select().from(chatTraces).where(gte(chatTraces.createdAt, since));
  console.log(report(rows, days));
  process.exit(0);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
