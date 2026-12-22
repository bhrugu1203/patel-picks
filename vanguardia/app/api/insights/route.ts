import Anthropic from "@anthropic-ai/sdk";
import { getAllSettings, listSnapshots, listTransactions } from "@/lib/db";
import { ruleBasedAudit } from "@/lib/insights";
import { computeAll } from "@/lib/metrics";
import { buildAnalystContext, plannerAudit } from "@/lib/planner/analyst";
import { buildBaseline } from "@/lib/planner/baseline";
import type { InsightReport } from "@/lib/types";

const MODEL = "claude-opus-5-5";

/** Structured output: every observation must cite one of the engine traces we actually computed. */
function schemaFor(mathRefs: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["headline", "observations", "actions"],
    properties: {
      headline: { type: "string" },
      observations: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "severity", "detail", "mathRef"],
          properties: {
            title: { type: "string" },
            severity: {
              type: "string",
              enum: ["positive", "watch", "critical"],
            },
            detail: { type: "string" },
            mathRef: { type: "string", enum: [...mathRefs, "none"] },
          },
        },
      },
      actions: { type: "array", items: { type: "string" } },
    },
  };
}

const SYSTEM = `You are a fiduciary personal financial analyst explaining one household's plan. You do not calculate: deterministic engines already did.
The "plan" object holds their results: a five-pillar health score, guardrail nudges, the Next Best Dollar waterfall (employer match → high-interest debt → emergency fund → tax-advantaged accounts → goals and index investing), taxes and withholding, and a 6-month layoff stress test. The "metrics" object adds the ledger audit, allocation drift, the rental deal and the retirement projection.
Rules:
- Quote the live numbers exactly as given (e.g. "$48,200 cash covers 5.3 months of $9,100 spending"). Never invent, re-derive or round differently.
- Every observation sets mathRef to the trace id it explains (plan.traces[].mathRef). Use "none" only for metrics with no trace (deal, allocation, projection).
- Follow the waterfall order; never advise skipping an earlier unfinished step for a later one.
- Zero conflicts: never name a bank, broker, fund company, card, app, insurer, ticker or specific security. Say "high-yield savings account", "low-cost broad index fund", "term life insurance".
- 5-7 observations, one to three sentences each, most urgent first. 3-5 actions, each with a dollar figure and an order.
Fractions: savingsRate, dti, ytdReturn, capRate and cashOnCash in metrics are fractions; allocation fields are already percent.`;

export async function POST() {
  const { metrics } = computeAll();
  const settings = getAllSettings();
  const snaps = listSnapshots();
  const baseline = buildBaseline(
    listTransactions(),
    snaps[snaps.length - 1],
    settings,
  );
  const ctx = buildAnalystContext(
    baseline,
    settings.advisor,
    settings.goals.goals,
    settings.paycheck.frequency === "weekly" ? 52 : 26,
  );
  const traces = ctx.traces;
  const extra = { metrics, traces, healthScore: ctx.health.score };

  /** Engine-built report first, then the ledger audit's deal / allocation / projection notes it doesn't cover. */
  const fallback = (note: string): InsightReport => {
    const plan = plannerAudit(ctx);
    const legacy = ruleBasedAudit(metrics);
    const more = legacy.observations.filter((o) =>
      /deal|rental|dscr|allocation|drift|retire|projection|budget/i.test(
        o.title,
      ),
    );
    return {
      ...plan,
      observations: [...plan.observations, ...more].slice(0, 9),
      actions: plan.actions,
      source: "rules",
      note,
      ...extra,
    };
  };

  if (!process.env.ANTHROPIC_API_KEY)
    return Response.json(
      fallback(
        "ANTHROPIC_API_KEY is not set: showing the engine-built analysis.",
      ),
    );

  try {
    const client = new Anthropic();
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "medium",
        format: {
          type: "json_schema",
          schema: schemaFor(traces.map((t) => t.id)),
        },
      },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `Household plan and metrics (JSON):\n${JSON.stringify({ plan: ctx.facts, metrics })}`,
        },
      ],
    });

    if (
      response.stop_reason === "refusal" ||
      response.stop_reason === "max_tokens"
    ) {
      return Response.json(
        fallback(
          `Claude stopped (${response.stop_reason}); showing the engine-built analysis.`,
        ),
      );
    }
    const text = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("");
    const parsed = JSON.parse(text) as Pick<
      InsightReport,
      "headline" | "observations" | "actions"
    >;
    const known = new Set(traces.map((t) => t.id));
    const observations = parsed.observations.map((o) => ({
      ...o,
      mathRef: o.mathRef && known.has(o.mathRef) ? o.mathRef : undefined,
    }));
    return Response.json({
      ...parsed,
      observations,
      source: "claude",
      model: response.model,
      ...extra,
    } satisfies InsightReport);
  } catch (err) {
    let reason = "unexpected error";
    if (err instanceof Anthropic.AuthenticationError)
      reason = "the API key was rejected";
    else if (err instanceof Anthropic.RateLimitError) reason = "rate limited";
    else if (err instanceof Anthropic.APIConnectionError)
      reason = "could not reach the API";
    else if (err instanceof Anthropic.APIError)
      reason = `API error ${err.status ?? ""}`.trim();
    else if (err instanceof SyntaxError)
      reason = "the response was not valid JSON";
    console.error("[insights]", err);
    return Response.json(
      fallback(
        `Claude request failed (${reason}); showing the engine-built analysis.`,
      ),
    );
  }
}
