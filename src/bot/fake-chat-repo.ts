/** In-memory ChatRepo for chat tests. Only imported by *.test.ts files. */
import { randomUUID } from "node:crypto";
import type { ChatSetup } from "@/chat/apply-ops";
import type { TraceRecord } from "@/chat/trace";
import type { MorningMessageView } from "@/copy/morning-message";
import type { ChatHistoryItem } from "../../prompts/chat.v2";
import type { ChatRepo, ProposalStatus, StoredProposal } from "./chat-repo";

export interface FakeChatState {
  setup: ChatSetup;
  messages: (ChatHistoryItem & { updateId: string | null; at: Date })[];
  proposals: StoredProposal[];
  busyUntil: Date | null;
  saves: number;
  failSave: boolean;
  /** Runs inside saveIfFresh before the fresh read (to change data "concurrently" in tests). */
  beforeSave: (() => Promise<void>) | null;
  today: MorningMessageView | null;
  traces: TraceRecord[];
  failTrace: boolean;
}

export function createFakeChatRepo(opts: {
  userId?: string;
  chatId?: string;
  setup: ChatSetup;
  today?: MorningMessageView | null;
  clock?: () => Date;
}) {
  const userId = opts.userId ?? "u1";
  const chatId = opts.chatId ?? "111";
  const clock = opts.clock ?? (() => new Date());
  const state: FakeChatState = {
    setup: structuredClone(opts.setup),
    messages: [],
    proposals: [],
    busyUntil: null,
    saves: 0,
    failSave: false,
    beforeSave: null,
    traces: [],
    failTrace: false,
    today: opts.today ?? null,
  };

  const repo: ChatRepo = {
    async findUserByChat(c) {
      return c === chatId ? { userId, timeZone: state.setup.timeZone } : null;
    },
    async recordIncoming(_u, updateId, text) {
      if (state.messages.some((m) => m.updateId === updateId)) return false;
      state.messages.push({ role: "user", text, updateId, at: clock() });
      return true;
    },
    async saveBotMessage(_u, text) {
      state.messages.push({ role: "bot", text, updateId: null, at: clock() });
    },
    async loadHistory(_u, since, limit) {
      return state.messages
        .filter((m) => m.at >= since)
        .slice(-limit)
        .map(({ role, text }) => ({ role, text }));
    },
    async clearHistory() {
      state.messages = [];
    },
    async tryLock(_u, now, until) {
      if (state.busyUntil && state.busyUntil >= now) return false;
      state.busyUntil = until;
      return true;
    },
    async unlock() {
      state.busyUntil = null;
    },
    async loadSetup() {
      return structuredClone(state.setup);
    },
    async loadToday() {
      return state.today;
    },
    async saveIfFresh(_u, build) {
      if (state.beforeSave) await state.beforeSave();
      const changes = build(structuredClone(state.setup));
      if (!changes) return "stale";
      if (state.failSave) throw new Error("db down");
      state.saves++;
      // Built on a copy and swapped in at the end: all-or-nothing like the real transaction.
      const s = structuredClone(state.setup);
      if (changes.profile) {
        const { timeZone, ...rest } = changes.profile;
        s.timeZone = timeZone;
        s.profile = rest;
      }
      const goalIds: Record<string, string> = {};
      if (changes.goals) {
        s.goals = changes.goals.map((g) => {
          const id = g.id ?? randomUUID();
          goalIds[g.key] = id;
          const old = s.goals.find((x) => x.id === g.id);
          return {
            id,
            title: g.title,
            deadline: g.deadline,
            currentLevel: g.currentLevel,
            status: g.status,
            priority: null,
            createdAt: old?.createdAt ?? clock().toISOString(),
            tasks: old?.tasks ?? [],
          };
        });
      }
      for (const [key, list] of Object.entries(changes.tasks)) {
        const goal = s.goals.find((g) => g.id === (goalIds[key] ?? key));
        if (!goal) continue;
        goal.tasks = list.map((t) => ({
          id: t.id ?? randomUUID(),
          title: t.title,
          estimatedMinutes: t.estimatedMinutes,
          remainingMinutes: t.done ? 0 : t.estimatedMinutes,
          done: t.done,
          isEstimate: t.isEstimate,
          dropped: t.dropped,
        }));
      }
      if (changes.blocks) s.blocks = changes.blocks;
      if (changes.habits) {
        s.habits = changes.habits.map((h) => {
          const id = h.id ?? randomUUID();
          return { ...h, id, key: id };
        });
      }
      state.setup = s;
      return "saved";
    },
    async createProposal(p) {
      const id = randomUUID();
      state.proposals.push({ ...p, id, status: "pending", messageId: null });
      return id;
    },
    async setProposalMessage(id, messageId) {
      find(id)!.messageId = messageId;
    },
    async closeOpenProposals() {
      const open = state.proposals.filter((p) => p.status === "pending");
      for (const p of open) p.status = "cancelled";
      return open.map((p) => ({ ...p }));
    },
    async findProposal(c, id) {
      const p = find(id);
      return c === chatId && p ? { ...p } : null;
    },
    async finishProposal(id, status) {
      const p = find(id);
      if (!p || p.status !== "pending") return false;
      p.status = status;
      return true;
    },
    async setProposalStatus(id, status: ProposalStatus) {
      find(id)!.status = status;
    },
    async saveTrace(t) {
      if (state.failTrace) throw new Error("trace db down");
      state.traces.push(t);
    },
  };

  function find(id: string) {
    return state.proposals.find((p) => p.id === id);
  }

  return { repo, state, userId, chatId };
}
