import { NextResponse } from "next/server";
import { generateText, type LanguageModel } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { AskSchema, PlanSchema, type PlanPayload } from "@/lib/schema";
import { guardSql } from "@/lib/sql-guard";
import { resolveOpenRouterBaseURL } from "@/lib/openrouter-base";
import { SYSTEM_PROMPT, buildPrompt } from "@/lib/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Até 3 tentativas, 22s cada, com teto de 50s para caber na função.
export const maxDuration = 60;

const ATTEMPT_MS = 22_000;
const BUDGET_MS = 50_000;
const DEFAULT_PRIMARY = "google/gemma-4-26b-a4b-it:free";
const DEFAULT_FALLBACKS = ["google/gemma-4-31b-it:free", "openrouter/free"];
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 10;

const rateBuckets = new Map<string, { resetAt: number; count: number }>();

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first;
  return request.headers.get("x-real-ip")?.trim() || "local";
}

function tooManyRequests(ip: string): boolean {
  const now = Date.now();
  const current = rateBuckets.get(ip);
  if (!current || now >= current.resetAt) {
    rateBuckets.set(ip, { resetAt: now + RATE_WINDOW_MS, count: 1 });
    if (rateBuckets.size > 2000) {
      for (const [key, value] of rateBuckets) {
        if (now >= value.resetAt) rateBuckets.delete(key);
      }
    }
    return false;
  }
  current.count += 1;
  return current.count > RATE_LIMIT;
}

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
  return { code: "ai_error", status: 502, message: "Não foi possível consultar o modelo agora." };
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

function fallbackModels(primary: string): string[] {
  const raw = process.env.OPENROUTER_FALLBACK_MODELS;
  // Variável vazia não pode apagar os reservas. Só uma lista de verdade substitui o padrão.
  const source = raw === undefined || raw.trim() === "" ? DEFAULT_FALLBACKS : raw.split(",");
  const seen = new Set<string>([primary]);
  const picked: string[] = [];
  for (const item of source) {
    const id = item.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    picked.push(id);
    if (picked.length === 2) break;
  }
  return picked;
}

function safeErrorText(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return message.replace(/sk-or-v1-[a-z0-9]+/gi, "[key]").slice(0, 160);
}

async function askModel(model: LanguageModel, prompt: string, timeoutMs: number): Promise<PlanPayload> {
  // Modelos gratuitos costumam recusar `response_format` (json_schema).
  // Pedimos o JSON no texto e validamos com o mesmo schema de antes.
  const { text } = await generateText({
    model,
    system: `${SYSTEM_PROMPT}\n\nResponda SOMENTE com um objeto JSON válido, sem markdown, sem comentários.`,
    prompt: `${prompt}\n\nFormato exato: {"inScope":boolean,"sql":string|null,"title":string,"chartType":"kpi"|"line"|"area"|"bar"|"table","xKey":string|null,"yKey":string|null,"interpretation":string|null,"followUps":{"pt":string[],"en":string[]}}`,
    temperature: 0,
    maxOutputTokens: 1200,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(timeoutMs),
  });

  const parsed = await parseJsonLoosely(text);
  if (!parsed) {
    throw new Error("O modelo não devolveu um plano válido.");
  }
  return parsed;
}

export async function POST(request: Request) {
  if (tooManyRequests(clientIp(request))) {
    return NextResponse.json(
      {
        code: "too_many_requests",
        message: "Muitas perguntas seguidas. Espere um minuto e tente de novo.",
      },
      { status: 429 },
    );
  }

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
        message: "Defina OPENROUTER_API_KEY para perguntas livres. As perguntas sugeridas continuam disponíveis.",
      },
      { status: 503 },
    );
  }

  const openrouter = createOpenRouter({
    apiKey,
    baseURL: resolveOpenRouterBaseURL(),
  });
  const primary = process.env.OPENROUTER_MODEL?.trim() || DEFAULT_PRIMARY;
  // No máximo dois reservas, também em produção. A lista do ambiente não
  // dispara uma cascata: cada modelo é chamado uma vez (maxRetries: 0).
  const fallbacks = fallbackModels(primary);

  const prompt = buildPrompt({
    question: parsed.data.question,
    lang: parsed.data.lang,
    previousSql: parsed.data.previousSql,
    previousError: parsed.data.previousError,
  });

  let lastFailure: Failure | null = null;
  const started = Date.now();

  for (const modelId of [primary, ...fallbacks]) {
    const remaining = BUDGET_MS - (Date.now() - started);
    if (remaining < 8_000) break;
    try {
      const plan = await askModel(
        openrouter(modelId, {
          // Sem cadeia de raciocínio: o modelo gratuito estourava os 14s e a rota devolvia 502.
          reasoning: { effort: "none", exclude: true },
          provider: { sort: "latency" },
        }),
        prompt,
        Math.min(ATTEMPT_MS, remaining),
      );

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

      // followUps vem nos dois idiomas; o cliente troca PT/EN sem nova chamada.
      const { followUps, ...rest } = plan;
      return NextResponse.json({
        plan: {
          ...rest,
          sql: check.sql,
          followUps: followUps?.[parsed.data.lang] ?? null,
          followUpsByLang: followUps ?? null,
        },
        model: modelId,
      });
    } catch (error) {
      lastFailure = failureFrom(error);
      console.error(`[ask] ${modelId} status=${statusOf(error) ?? "none"} ${safeErrorText(error)}`);
      // Chave inválida não melhora tentando outro modelo.
      if (lastFailure.code === "bad_key") break;
    }
  }

  const failure = lastFailure ?? { code: "ai_error", status: 502, message: "Falha desconhecida." };
  return NextResponse.json({ code: failure.code, message: failure.message }, { status: failure.status });
}
