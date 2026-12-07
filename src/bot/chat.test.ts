import { describe, expect, it, vi } from "vitest";
import { op, type ChatOp, type ChatOutput } from "@/ai/chat-schema";
import type { GenerateResult, LlmProvider } from "@/ai/providers/types";
import { G1, H2, sampleSetup } from "@/chat/test-fixtures";
import { chatCopy } from "@/copy/chat";
import { parseCallback, type ProposalCallback } from "@/lib/callback-data";
import {
  errorHead,
  handleChatCommand,
  handleChatText,
  handleProposalPress,
  type ChatDeps,
} from "./chat";
import { createFakeChatRepo } from "./fake-chat-repo";
import { createFakeChannel } from "./fake-repo";

const NOW = new Date("2026-12-08T14:00:00Z"); // 21:00 in Vietnam

function fakeProvider(answers: (GenerateResult<ChatOutput> | ChatOutput)[]): LlmProvider & {
  prompts: string[];
} {
  const prompts: string[] = [];
  return {
    id: "openai",
    model: "fake",
    prompts,
    async generate(req) {
      prompts.push(req.user);
      const next = answers.shift();
      if (!next) throw new Error("no more answers");
      const result =
        "ok" in next
          ? next
          : {
              ok: true as const,
              data: next,
              raw: null,
              model: "fake",
              usage: { inputTokens: 0, outputTokens: 0 },
            };
      return result as never;
    },
  };
}

function setup(
  opts: {
    answers?: (GenerateResult<ChatOutput> | ChatOutput)[];
    key?: "no_key" | "unreadable";
  } = {},
) {
  let now = NOW;
  const fake = createFakeChatRepo({ setup: sampleSetup(), clock: () => now });
  const ch = createFakeChannel();
  const provider = fakeProvider(opts.answers ?? []);
  const deferred: (() => Promise<void>)[] = [];
  const logs: Record<string, unknown>[] = [];
  const deps: ChatDeps = {
    repo: fake.repo,
    channel: ch.channel,
    getProviders: async () => opts.key ?? { provider },
    defer: (task) => {
      deferred.push(task);
    },
    now: () => now,
    webUrl: "https://example.test/setup",
    log: (e) => logs.push(e),
  };
  let update = 1;
  const send = async (text: string, chatId = "111") => {
    await handleChatText(deps, { chatId, updateId: String(update++), text });
    while (deferred.length) await deferred.shift()!();
  };
  const lastButtons = () => {
    const msg = [...ch.sent].reverse().find((m) => m.message.buttons?.length);
    if (!msg) throw new Error("no message with buttons");
    const [apply, cancel] = msg.message.buttons![0]!;
    return {
      messageId: msg.messageId,
      apply: parseCallback(apply!.data) as ProposalCallback,
      cancel: parseCallback(cancel!.data) as ProposalCallback,
    };
  };
  const press = (cb: ProposalCallback, messageId: string, chatId = "111") =>
    handleProposalPress(deps, { chatId, messageId }, cb);
  return {
    ...ch,
    ...fake,
    deps,
    provider,
    send,
    press,
    lastButtons,
    logs,
    setNow: (d: Date) => (now = d),
  };
}

const reply = (text: string, ops: ChatOp[] = []): ChatOutput => ({ reply: text, ops });
const moveBlock = reply("Mình sẽ dời giờ học tiếng Anh thứ 3 sang 21:00.", [
  op("block.update", { ref: "B1", start: "21:00", end: "22:00" }),
]);

describe("chat: questions", () => {
  it("answers without proposing anything and keeps history", async () => {
    const s = setup({ answers: [reply("Hôm nay bạn có 3 việc."), reply("Việc 1 là viết bài.")] });
    await s.send("hôm nay tôi làm gì?");
    expect(s.sent.map((m) => m.message.html)).toEqual(["Hôm nay bạn có 3 việc."]);
    expect(s.state.proposals).toHaveLength(0);

    await s.send("việc đầu là gì?");
    // The second prompt carries the first exchange, and the user's data with refs.
    expect(s.provider.prompts[1]).toContain("Người dùng: hôm nay tôi làm gì?");
    expect(s.provider.prompts[1]).toContain("Bạn: Hôm nay bạn có 3 việc.");
    expect(s.provider.prompts[1]).toContain("# Tin nhắn mới\nviệc đầu là gì?");
    expect(s.provider.prompts[1]).toContain("B1 Thứ ba 20:00–21:00 «Học tiếng Anh»");
    expect(s.state.busyUntil).toBeNull();
  });

  it("never logs message text", async () => {
    const s = setup({ answers: [reply("bí mật trả lời")] });
    await s.send("bí mật câu hỏi");
    expect(JSON.stringify(s.logs)).not.toContain("bí mật");
  });
});

describe("chat: proposals", () => {
  it("shows a preview and saves nothing until Áp dụng", async () => {
    const s = setup({ answers: [moveBlock] });
    await s.send("dời giờ học tiếng Anh thứ 3 sang 9h tối");
    const preview = s.sent.at(-1)!.message;
    expect(preview.html).toContain(chatCopy.previewHeading);
    expect(preview.html).toContain("Thứ ba 21:00–22:00");
    expect(s.state.saves).toBe(0);

    const b = s.lastButtons();
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastApplied);
    expect(s.state.saves).toBe(1);
    expect(s.state.setup.blocks[0]).toMatchObject({ startMinute: 1260, endMinute: 1320 });
    expect(s.edits.at(-1)?.message.html).toContain(chatCopy.appliedNote);
    expect(s.edits.at(-1)?.message.buttons ?? []).toHaveLength(0);

    // Pressing again changes nothing.
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastDone);
    expect(s.state.saves).toBe(1);
  });

  it("Hủy saves nothing", async () => {
    const s = setup({ answers: [moveBlock] });
    await s.send("dời giờ học");
    const b = s.lastButtons();
    expect(await s.press(b.cancel, b.messageId)).toBe(chatCopy.toastCancelled);
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastDone);
    expect(s.state.saves).toBe(0);
  });

  it("refuses a stranger and an expired proposal", async () => {
    const s = setup({ answers: [moveBlock] });
    await s.send("dời giờ học");
    const b = s.lastButtons();
    expect(await s.press(b.apply, b.messageId, "999")).toBe(chatCopy.toastDone);

    s.setNow(new Date(NOW.getTime() + 31 * 60 * 1000));
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastExpired);
    expect(s.state.saves).toBe(0);
  });

  it("a new proposal replaces the open one", async () => {
    const s = setup({ answers: [moveBlock, moveBlock] });
    await s.send("dời giờ học");
    const first = s.lastButtons();
    await s.send("dời giờ học lần nữa");
    expect(s.edits.at(-1)).toMatchObject({ messageId: first.messageId });
    expect(s.edits.at(-1)?.message.html).toContain(chatCopy.replacedNote);
    expect(await s.press(first.apply, first.messageId)).toBe(chatCopy.toastDone);
  });

  it("does not overwrite when the data changed in between", async () => {
    const s = setup({
      answers: [reply("Mình sẽ xóa thói quen chạy bộ.", [op("habit.delete", { ref: "H2" })])],
    });
    await s.send("bỏ chạy bộ");
    const b = s.lastButtons();
    // Meanwhile on the web: the habit list changed, H2 is now another habit.
    s.state.setup.habits[1] = {
      ...s.state.setup.habits[1]!,
      id: "cccccccc-0000-4000-8000-000000000001",
    };
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastStale);
    expect(s.state.saves).toBe(0);
    expect(s.state.setup.habits).toHaveLength(2);
    expect(s.state.proposals[0]?.status).toBe("failed");
    expect(s.state.setup.habits[1]?.id).not.toBe(H2);
  });

  it("checks freshness inside the save, not before it", async () => {
    const s = setup({
      answers: [reply("Mình sẽ xóa thói quen chạy bộ.", [op("habit.delete", { ref: "H2" })])],
    });
    await s.send("bỏ chạy bộ");
    const b = s.lastButtons();
    // The web saves right after the press read the data, before the chat save got the lock.
    s.state.beforeSave = async () => {
      s.state.setup.habits[1] = {
        ...s.state.setup.habits[1]!,
        id: "cccccccc-0000-4000-8000-000000000002",
      };
    };
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastStale);
    expect(s.state.saves).toBe(0);
    expect(s.state.setup.habits).toHaveLength(2);
  });

  it("explains invalid ops instead of proposing them", async () => {
    const s = setup({
      answers: [
        reply("Mình sẽ thêm 2 thói quen.", [
          op("habit.add", { title: "A" }),
          op("habit.add", { title: "B" }),
        ]),
      ],
    });
    await s.send("thêm 2 thói quen");
    expect(s.sent.at(-1)?.message.html).toContain("tối đa 3 thói quen");
    expect(s.state.proposals).toHaveLength(0);
  });

  it("reports a failed save and lets nothing half-done look applied", async () => {
    const s = setup({ answers: [moveBlock] });
    await s.send("dời giờ học");
    s.state.failSave = true;
    const b = s.lastButtons();
    expect(await s.press(b.apply, b.messageId)).toBe(chatCopy.toastFailed);
    expect(s.edits.at(-1)?.message.html).toContain(chatCopy.failedNote);
    expect(s.state.setup.blocks).toEqual(sampleSetup().blocks);
    expect(s.state.proposals[0]?.status).toBe("failed");
  });

  it("adds tasks to a goal", async () => {
    const s = setup({
      answers: [
        reply("Mình sẽ thêm việc.", [
          op("task.add", { ref: "G1", title: "Đọc 1 bài báo", minutes: 20, position: "top" }),
        ]),
      ],
    });
    await s.send("thêm việc đọc báo lên đầu IELTS");
    const b = s.lastButtons();
    await s.press(b.apply, b.messageId);
    expect(s.state.setup.goals.find((g) => g.id === G1)?.tasks[0]?.title).toBe("Đọc 1 bài báo");
  });
});

describe("chat: guards", () => {
  it("handles a resent Telegram update once", async () => {
    const s = setup({ answers: [reply("ok")] });
    await handleChatText(s.deps, { chatId: "111", updateId: "42", text: "hi" });
    await handleChatText(s.deps, { chatId: "111", updateId: "42", text: "hi" });
    expect(s.state.messages.filter((m) => m.role === "user")).toHaveLength(1);
    expect(s.sent).toHaveLength(0); // the second copy got no "busy" reply either
  });

  it("allows one AI call at a time", async () => {
    const s = setup({ answers: [reply("ok")] });
    await handleChatText(s.deps, { chatId: "111", updateId: "1", text: "câu 1" });
    await handleChatText(s.deps, { chatId: "111", updateId: "2", text: "câu 2" });
    expect(s.sent.at(-1)?.message.html).toBe(chatCopy.busy);
  });

  it("guides users without a key, and unlinked chats", async () => {
    const s = setup({ key: "no_key" });
    await s.send("hello");
    expect(s.sent.at(-1)?.message.html).toContain("API key");
    expect(s.sent.at(-1)?.message.html).toContain("https://example.test/setup");
    await s.send("hello", "999");
    expect(s.sent.at(-1)?.message.html).toBe(chatCopy.notLinked);
  });

  it("turns AI errors into plain words and frees the lock", async () => {
    const s = setup({ answers: [{ ok: false, error: "no_credit", model: "fake" }] });
    await s.send("hello");
    expect(s.sent.at(-1)?.message.html).toContain("hết hạn mức");
    expect(s.state.busyUntil).toBeNull();
  });

  it("rejects very long messages without calling the AI", async () => {
    const s = setup();
    await s.send("a".repeat(1001));
    expect(s.sent.at(-1)?.message.html).toBe(chatCopy.tooLong);
  });

  it("times out a slow AI", async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      s.provider.generate = () => new Promise(() => {});
      s.deps.aiTimeoutMs = 1000;
      const done = s.send("hello");
      await vi.advanceTimersByTimeAsync(1500);
      await done;
      expect(s.sent.at(-1)?.message.html).toContain("lâu quá");
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("chat: quick commands", () => {
  it("/muctieu, /lich, /quen work without AI", async () => {
    const s = setup({ answers: [reply("ok")] });
    await handleChatCommand(s.deps, "111", "muctieu");
    expect(s.sent.at(-1)?.message.html).toContain("IELTS 7.0");
    expect(s.sent.at(-1)?.message.html).toContain("còn 2 việc");
    await handleChatCommand(s.deps, "111", "lich");
    expect(s.sent.at(-1)?.message.html).toContain("20:00–21:00 · Học tiếng Anh");
    await s.send("hi");
    await handleChatCommand(s.deps, "111", "quen");
    expect(s.state.messages).toHaveLength(0);
    await handleChatCommand(s.deps, "111", "homnay");
    expect(s.sent.at(-1)?.message.html).toBe(chatCopy.noPlanToday);
  });
});

describe("chat: traces (giaidoan-chat-ai-2 §6)", () => {
  const outcomes = (s: ReturnType<typeof setup>) =>
    s.state.traces.map((t) => [t.kind, t.outcome, t.errorCode]);

  it("a reply: one trace with steps, tokens and version", async () => {
    const s = setup({
      answers: [
        {
          ok: true,
          data: reply("Hôm nay bạn có 3 việc."),
          raw: null,
          model: "fake-model",
          usage: { inputTokens: 3000, outputTokens: 120, cacheReadTokens: 2048 },
        },
      ],
    });
    await s.send("hôm nay tôi làm gì?");
    expect(s.state.traces).toHaveLength(1);
    const t = s.state.traces[0]!;
    expect(t).toMatchObject({
      kind: "message",
      outcome: "reply",
      errorCode: null,
      userId: "u1",
      promptVersion: "chat.v2",
      model: "fake-model",
      aiAttempts: 1,
      historyLen: 0,
      opsCount: 0,
      tokensIn: 3000,
      tokensOut: 120,
      tokensCacheRead: 2048,
    });
    expect(t.steps.map((x) => x.s)).toEqual([
      "find",
      "dedupe",
      "key",
      "lock",
      "load",
      "ai",
      "send",
    ]);
  });

  it("a proposal and its press are linked", async () => {
    const s = setup({
      answers: [moveBlock, reply("Mình sẽ xóa chạy bộ.", [op("habit.delete", { ref: "H2" })])],
    });
    await s.send("dời giờ học");
    let b = s.lastButtons();
    await s.press(b.apply, b.messageId);
    const [msg, press] = s.state.traces;
    expect(msg).toMatchObject({ outcome: "proposal", opsCount: 1, opKinds: ["block.update"] });
    expect(msg!.proposalId).toBe(s.state.proposals[0]!.id);
    expect(press).toMatchObject({
      kind: "press",
      outcome: "applied",
      parentId: msg!.id,
      proposalId: msg!.proposalId,
      opKinds: ["block.update"],
    });

    await s.send("bỏ chạy bộ");
    b = s.lastButtons();
    await s.press(b.cancel, b.messageId);
    expect(s.state.traces.at(-1)).toMatchObject({ kind: "press", outcome: "cancelled" });
  });

  it("records every guard with its outcome", async () => {
    const s = setup({
      answers: [
        { ok: false, error: "rate_limited", model: "fake" },
        reply("Mình sẽ thêm 2 thói quen.", [
          op("habit.add", { title: "A" }),
          op("habit.add", { title: "B" }),
        ]),
      ],
    });
    await s.send("a");
    await s.send("thêm 2 thói quen");
    await s.send("x".repeat(1001));
    await handleChatText(s.deps, { chatId: "111", updateId: "1", text: "lặp" });
    await s.send("ai đó", "999");
    await handleChatCommand(s.deps, "111", "lich");
    expect(outcomes(s)).toEqual([
      ["message", "ai_error", "rate_limited"],
      ["message", "invalid", "max_habits"],
      ["message", "too_long", null],
      ["message", "duplicate", null],
      ["message", "not_linked", null],
      ["command", "command", null],
    ]);
    expect(s.state.traces[4]!.userId).toBeNull();
  });

  it("stale and failed saves", async () => {
    const s = setup({
      answers: [
        reply("Mình sẽ xóa thói quen chạy bộ.", [op("habit.delete", { ref: "H2" })]),
        moveBlock,
      ],
    });
    await s.send("bỏ chạy bộ");
    let b = s.lastButtons();
    s.state.setup.habits[1] = {
      ...s.state.setup.habits[1]!,
      id: "cccccccc-0000-4000-8000-000000000003",
    };
    await s.press(b.apply, b.messageId);
    await s.send("dời giờ học");
    b = s.lastButtons();
    s.state.failSave = true;
    await s.press(b.apply, b.messageId);
    expect(outcomes(s).filter(([k]) => k === "press")).toEqual([
      ["press", "stale", null],
      ["press", "failed", "save_failed"],
    ]);
  });

  it("no key and busy", async () => {
    const s = setup({ key: "no_key" });
    await s.send("hello");
    const t = setup({ key: "unreadable" });
    await t.send("hello");
    const u = setup({ answers: [reply("ok")] });
    await handleChatText(u.deps, { chatId: "111", updateId: "1", text: "câu 1" });
    await handleChatText(u.deps, { chatId: "111", updateId: "2", text: "câu 2" });
    expect(outcomes(s)).toEqual([["message", "no_key", null]]);
    expect(outcomes(t)).toEqual([["message", "no_key", "key_unreadable"]]);
    expect(outcomes(u)).toEqual([["message", "busy", null]]);
  });

  it("never holds any text: not the message, the reply or a name", async () => {
    const s = setup({
      answers: [
        reply("bí mật trả lời", [op("habit.add", { title: "Thói quen bí mật" })]),
        { ok: false, error: "unknown", model: "fake", detail: "bí mật chi tiết" },
      ],
    });
    await s.send("bí mật câu hỏi");
    const b = s.lastButtons();
    await s.press(b.apply, b.messageId);
    await s.send("bí mật lần hai");
    const all = JSON.stringify(s.state.traces) + JSON.stringify(s.logs);
    expect(s.state.traces).toHaveLength(3);
    expect(all).not.toContain("bí mật");
    expect(all).not.toContain("Đọc sách");
    expect(all).not.toContain("example.test");
  });

  it("logs only the code part of a provider error", () => {
    expect(errorHead("HTTP 429 rate_limit_exceeded: Bạn gửi «việc riêng» quá nhanh")).toBe(
      "HTTP 429 rate_limit_exceeded",
    );
    expect(errorHead("APIConnectionError: fetch failed")).toBe("APIConnectionError");
    expect(errorHead("HTTP 400: bad")).toBe("HTTP 400");
    expect(errorHead("Error bí mật")).toBeNull();
    expect(errorHead("bí mật chi tiết")).toBeNull();
    expect(errorHead(undefined)).toBeNull();
  });

  it("a trace that cannot be saved does not break the reply", async () => {
    const s = setup({ answers: [reply("Hôm nay bạn có 3 việc.")] });
    s.state.failTrace = true;
    await s.send("hôm nay tôi làm gì?");
    expect(s.sent.at(-1)?.message.html).toBe("Hôm nay bạn có 3 việc.");
    expect(s.logs.some((l) => l.event === "chat_trace_save_failed")).toBe(true);
  });
});
