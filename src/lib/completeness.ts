/** "x% dữ liệu đã đủ" card (docs/02 §6). Never blocks the user; only points to the next gap. */

export interface CompletenessInput {
  profileSaved: boolean;
  goals: { title: string; deadline: string; currentLevel: string; taskCount: number }[];
  blockCount: number;
  habitCount: number;
  telegramLinked: boolean;
}

export type CompletenessHint =
  | { code: "profile" }
  | { code: "goal" }
  | { code: "goal_title"; n: number }
  | { code: "goal_deadline"; n: number }
  | { code: "goal_level"; n: number }
  | { code: "goal_tasks"; n: number }
  | { code: "blocks" }
  | { code: "habit" }
  | { code: "telegram" }
  | { code: "done" };

export function completeness(input: CompletenessInput): { pct: number; hint: CompletenessHint } {
  const checks: [boolean, CompletenessHint][] = [
    [input.profileSaved, { code: "profile" }],
    [input.goals.length > 0, { code: "goal" }],
  ];
  input.goals.forEach((g, i) => {
    const n = i + 1;
    checks.push([g.title.trim().length > 0, { code: "goal_title", n }]);
    checks.push([g.deadline.length > 0, { code: "goal_deadline", n }]);
    checks.push([g.currentLevel.trim().length > 0, { code: "goal_level", n }]);
    checks.push([g.taskCount > 0, { code: "goal_tasks", n }]);
  });
  checks.push([input.blockCount > 0, { code: "blocks" }]);
  checks.push([input.habitCount > 0, { code: "habit" }]);
  checks.push([input.telegramLinked, { code: "telegram" }]);

  const ok = checks.filter(([pass]) => pass).length;
  const missing = checks.find(([pass]) => !pass);
  return {
    pct: Math.round((ok / checks.length) * 100),
    hint: missing ? missing[1] : { code: "done" },
  };
}
