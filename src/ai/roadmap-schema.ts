import { z } from "zod";

/**
 * Shape the model must return (sent to the API as structured output).
 * Keep it plain: range rules live in `RoadmapSchema` below and in roadmap-checks.ts,
 * because not every JSON Schema keyword is enforced by the API.
 */
export const RoadmapOutputSchema = z.object({
  tasks: z.array(
    z.object({
      title: z.string(),
      minutes: z.number().int(),
      week: z.number().int(),
    }),
  ),
  later_phases: z.array(
    z.object({
      title: z.string(),
      purpose: z.string(),
      estimated_minutes: z.number().int(),
    }),
  ),
  assumptions: z.array(z.string()),
});

/** Boundary validation applied to the parsed output (docs/03 §5, §8). */
export const RoadmapSchema = z.object({
  tasks: z
    .array(
      z.object({
        // Same limit as a task title in the list (setup-schemas TaskSchema): 200 rejected good tasks.
        title: z.string().trim().min(3).max(300),
        minutes: z.number().int().min(5).max(240),
        week: z.number().int().min(1).max(3),
      }),
    )
    .min(1)
    .max(60),
  later_phases: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(200),
        purpose: z.string().trim().max(500),
        estimated_minutes: z.number().int().min(0),
      }),
    )
    .max(20),
  assumptions: z.array(z.string().trim().max(500)).max(20),
});

export type RoadmapOutput = z.infer<typeof RoadmapOutputSchema>;
export type Roadmap = z.infer<typeof RoadmapSchema>;
