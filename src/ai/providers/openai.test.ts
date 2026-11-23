import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createOpenAiProvider } from "./openai";

const Schema = z.object({ title: z.string(), minutes: z.number().int() });

function completion(content: string, finishReason = "stop") {
  return {
    id: "chatcmpl-1",
    object: "chat.completion",
    created: 0,
    model: "gateway-model",
    choices: [
      {
        index: 0,
        finish_reason: finishReason,
        message: { role: "assistant", content, refusal: null },
      },
    ],
    usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
  };
}

/** Fake fetch that records requests and answers with a fixed status/body. */
function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "{}")) });
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return { fn, calls };
}

const req = { system: "sys", user: "user", schema: Schema, maxTokens: 1000 };

describe("createOpenAiProvider", () => {
  it("calls the custom base URL with a strict json_schema response format", async () => {
    const f = fakeFetch(200, completion('{"title":"Viết bài","minutes":50}'));
    const provider = createOpenAiProvider({
      apiKey: "test-key",
      baseURL: "https://gateway.example.com/v1",
      model: "my-model",
      fetch: f.fn,
    });

    const r = await provider.generate(req);

    expect(f.calls[0]?.url).toBe("https://gateway.example.com/v1/chat/completions");
    expect(f.calls[0]?.body.model).toBe("my-model");
    expect((f.calls[0]?.body.response_format as { type: string }).type).toBe("json_schema");
    expect(r).toMatchObject({
      ok: true,
      data: { title: "Viết bài", minutes: 50 },
      model: "gateway-model",
      usage: { inputTokens: 10, outputTokens: 20 },
    });
  });

  it("json_object mode puts the schema in the prompt and validates with Zod", async () => {
    const f = fakeFetch(200, completion('{"title":"Viết bài","minutes":50}'));
    const provider = createOpenAiProvider({ apiKey: "k", jsonMode: "json_object", fetch: f.fn });

    const r = await provider.generate(req);

    expect((f.calls[0]?.body.response_format as { type: string }).type).toBe("json_object");
    const messages = f.calls[0]?.body.messages as { content: string }[];
    expect(messages[0]?.content).toContain('"minutes"');
    expect(r.ok).toBe(true);
  });

  it("reports schema_invalid for JSON that does not match", async () => {
    const f = fakeFetch(200, completion('{"title":"x"}'));
    const provider = createOpenAiProvider({ apiKey: "k", jsonMode: "json_object", fetch: f.fn });
    expect(await provider.generate(req)).toMatchObject({ ok: false, error: "schema_invalid" });
  });

  it("reports truncated output", async () => {
    const f = fakeFetch(200, completion('{"title":"Vi', "length"));
    const provider = createOpenAiProvider({ apiKey: "k", jsonMode: "json_object", fetch: f.fn });
    expect(await provider.generate(req)).toMatchObject({ ok: false, error: "truncated" });
  });

  it.each([
    [401, { error: { message: "bad key" } }, "invalid_key"],
    [429, { error: { message: "slow down", code: "rate_limit_exceeded" } }, "rate_limited"],
    [429, { error: { message: "no money", code: "insufficient_quota" } }, "no_credit"],
    [402, { error: { message: "pay" } }, "no_credit"],
    [500, { error: { message: "boom" } }, "overloaded"],
  ])("maps HTTP %i to %s", async (status, body, kind) => {
    const f = fakeFetch(status, body);
    const provider = createOpenAiProvider({ apiKey: "k", fetch: f.fn, maxRetries: 0 });
    expect(await provider.generate(req)).toMatchObject({ ok: false, error: kind });
  });
});
