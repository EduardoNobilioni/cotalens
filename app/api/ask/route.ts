import { NextResponse } from "next/server";
import { APICallError, generateObject, generateText, NoObjectGeneratedError, type LanguageModel } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { AskSchema, PlanSchema, type PlanPayload } from "@/lib/schema";
import { guardSql } from "@/lib/sql-guard";
import { SYSTEM_PROMPT, buildPrompt } from "@/lib/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEOUT_MS = 32_000;

type Failure = { code: string; status: number; message: string };

function statusOf(error: unknown): number | null {
  if (error && typeof error === "object") {
    const candidate = error as { statusCode?: number; status?: number; responseBody?: string };
    if (typeof candidate.statusCode === "number") return candidate.statusCode;
    if (typeof candidate.status === "number") return candidate.status;
  }
  return null;
}

function failureFrom(error: unknown): Failure {
  const status = statusOf(error);
  if (status === 429) {
    return { code: "rate_limited", status: 429, message: "Limite do provedor gratuito atingido." };
  }
  if (status === 402) {
    return { code: "no_credit", status: 402, message: "Créditos do provedor esgotados." };
  }
  if (status === 401 || status === 403) {
    return { code: "bad_key", status: 401, message: "Chave do OpenRouter inválida." };
  }
  const message = error instanceof Error ? error.message : "Falha na chamada do modelo.";
  return { code: "ai_error", status: 502, message };
}

async function parseJsonLoosely(text: string): Promise<PlanPayload | null> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return PlanSchema.parse(JSON.parse(text.slice(start, end + 1)));
  } catch {
    return null;
  }
}

/** Vale repetir sem `response_format` quando a saída estruturada não está disponível. */
function shouldFallbackToText(error: unknown): boolean {
  if (NoObjectGeneratedError.isInstance(error)) return true;
  if (APICallError.isInstance(error)) {
    const status = error.statusCode ?? 0;
    return status === 400 || status === 404 || status === 422;
  }
  return false;
}

async function askModel(model: LanguageModel, prompt: string): Promise<PlanPayload> {
  try {
    const { object } = await generateObject({
      model,
      system: SYSTEM_PROMPT,
      prompt,
      schema: PlanSchema,
      temperature: 0.1,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return object;
  } catch (error) {
    if (!shouldFallbackToText(error)) throw error;

    // Alguns modelos gratuitos não aceitam `response_format` estruturado (400)
    // ou devolvem JSON em texto puro. Nesse caso pedimos o JSON no prompt.
    const { text } = await generateText({
      model,
      system: `${SYSTEM_PROMPT}\n\nResponda SOMENTE com um objeto JSON válido, sem markdown, sem comentários.`,
      prompt: `${prompt}\n\nFormato exato: {"inScope":boolean,"sql":string|null,"title":string,"chartType":"kpi"|"line"|"area"|"bar"|"table","xKey":string|null,"yKey":string|null,"interpretation":string|null}`,
      temperature: 0,
      maxRetries: 1,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const parsed = await parseJsonLoosely(text);
    if (!parsed) {
      throw new Error("O modelo não devolveu um plano válido.");
    }
    return parsed;
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ code: "bad_request", message: "JSON inválido." }, { status: 400 });
  }

  const parsed = AskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ code: "bad_request", message: "Pergunta inválida." }, { status: 400 });
  }

  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        code: "no_key",
        message: "Defina OPENROUTER_API_KEY para perguntas livres. O modo demo continua funcionando.",
      },
      { status: 503 },
    );
  }

  const openrouter = createOpenRouter({
    apiKey,
    // Permite apontar para um gateway compatível (auto-hospedado, proxy ou mock de teste).
    baseURL: process.env.OPENROUTER_BASE_URL?.trim() || undefined,
  });
  const primary = process.env.OPENROUTER_MODEL?.trim() || "openrouter/free";
  const fallbacks = (process.env.OPENROUTER_FALLBACK_MODELS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  const prompt = buildPrompt({
    question: parsed.data.question,
    lang: parsed.data.lang,
    previousSql: parsed.data.previousSql,
    previousError: parsed.data.previousError,
  });

  let lastFailure: Failure | null = null;

  for (const modelId of [primary, ...fallbacks]) {
    try {
      const plan = await askModel(openrouter(modelId), prompt);

      if (!plan.inScope) {
        return NextResponse.json({ plan: { ...plan, sql: null }, model: modelId });
      }

      if (!plan.sql) {
        throw new Error("Plano sem SQL.");
      }

      // Defesa em profundidade: o servidor recusa o que o cliente também recusaria.
      const check = guardSql(plan.sql);
      if (!check.ok) {
        return NextResponse.json(
          { code: "unsafe_sql", message: `Consulta recusada (${check.reason}).` },
          { status: 422 },
        );
      }

      return NextResponse.json({
        plan: { ...plan, sql: check.sql },
        model: modelId,
      });
    } catch (error) {
      lastFailure = failureFrom(error);
      // Chave inválida não melhora tentando outro modelo.
      if (lastFailure.code === "bad_key") break;
    }
  }

  const failure = lastFailure ?? { code: "ai_error", status: 502, message: "Falha desconhecida." };
  return NextResponse.json({ code: failure.code, message: failure.message }, { status: failure.status });
}
