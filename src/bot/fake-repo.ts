/** In-memory PlanRepo and MessageChannel for bot tests. Only imported by *.test.ts files. */
import type { MessageChannel, OutgoingMessage } from "@/channels/types";
import type { MorningMessageView } from "@/copy/morning-message";
import type { PlannerInput } from "@/planner/build";
import { SESSION_BREAK_MINUTES } from "@/planner/fit";
import type { DueUser, NewPlanItem, PlanRepo } from "./plan-repo";

export interface FakeTask {
  id: string;
  title: string;
  goalTitle: string;
  estimatedMinutes: number;
  remainingMinutes: number;
}

export interface FakePlan {
  id: string;
  userId: string;
  chatId: string;
  dateKey: string;
  status: "sent" | "closed";
  morningMessageId: string | null;
  footer: string;
  items: (NewPlanItem & { status: "pending" | "done" })[];
}

export function createFakeRepo(opts: {
  due?: DueUser[];
  input: PlannerInput;
  tasks: FakeTask[];
  chatIdByUser?: Record<string, string>;
}) {
  const plans: FakePlan[] = [];
  const tasks = new Map(opts.tasks.map((t) => [t.id, { ...t }]));
  let seq = 0;

  const repo: PlanRepo = {
    async findUsersDueForMorning() {
      return (opts.due ?? []).filter(
        (u) => !plans.some((p) => p.userId === u.userId && p.dateKey === u.dateKey),
      );
    },
    async loadPlannerInput() {
      return {
        input: structuredClone(opts.input),
        sessionMinutes: opts.input.profile.sessionMinutes,
        goalTitles: {},
        taskTitles: {},
      };
    },
    async createDailyPlan({ userId, dateKey, footer, items }) {
      if (plans.some((p) => p.userId === userId && p.dateKey === dateKey)) return null;
      const id = `plan-${++seq}`;
      plans.push({
        id,
        userId,
        chatId: opts.chatIdByUser?.[userId] ?? `chat-${userId}`,
        dateKey,
        status: "sent",
        morningMessageId: null,
        footer,
        items: items.map((i) => ({ ...i, status: "pending" })),
      });
      return id;
    },
    async deleteDailyPlan(planId) {
      const i = plans.findIndex((p) => p.id === planId);
      if (i >= 0) plans.splice(i, 1);
    },
    async setMorningMessage(planId, messageId) {
      const p = plans.find((x) => x.id === planId);
      if (p) p.morningMessageId = messageId;
    },
    async findPlanByChatAndDay(chatId, dateKey) {
      const p = plans.find((x) => x.chatId === chatId && x.dateKey === dateKey);
      return p
        ? { planId: p.id, userId: p.userId, status: p.status, morningMessageId: p.morningMessageId }
        : null;
    },
    async setItemDone(planId, slot, done) {
      const item = plans.find((p) => p.id === planId)?.items.find((i) => i.slot === slot);
      if (!item) return "not_found";
      const target = done ? "done" : "pending";
      if (item.status === target) return "unchanged";
      const task = tasks.get(item.taskId)!;
      task.remainingMinutes = done
        ? Math.max(0, task.remainingMinutes - item.minutes)
        : Math.min(task.estimatedMinutes, task.remainingMinutes + item.minutes);
      item.status = target;
      return "changed";
    },
    async loadMorningView(planId): Promise<MorningMessageView> {
      const p = plans.find((x) => x.id === planId)!;
      return {
        dateKey: p.dateKey,
        footer: p.footer,
        habits: [],
        items: p.items.map((i) => {
          const t = tasks.get(i.taskId)!;
          return {
            slot: i.slot,
            startMinute: i.startMinute,
            minutes: i.minutes,
            sessions: i.sessions,
            spanMinutes: i.minutes + (i.sessions - 1) * SESSION_BREAK_MINUTES,
            title: t.title,
            goalTitle: t.goalTitle,
            reasonText: i.reason,
            isPartial: i.minutes < t.estimatedMinutes,
            done: i.status === "done",
          };
        }),
      };
    },
  };

  return { repo, plans, tasks };
}

export function createFakeChannel(opts: { failSend?: boolean } = {}) {
  const sent: { chatId: string; message: OutgoingMessage; messageId: string }[] = [];
  const edits: { chatId: string; messageId: string; message: OutgoingMessage }[] = [];
  let seq = 100;
  const channel: MessageChannel = {
    async send(chatId, message) {
      if (opts.failSend) throw new Error("network down");
      const messageId = String(++seq);
      sent.push({ chatId, message, messageId });
      return { messageId };
    },
    async edit(chatId, messageId, message) {
      edits.push({ chatId, messageId, message });
    },
    async removeButtons() {},
  };
  return { channel, sent, edits };
}
