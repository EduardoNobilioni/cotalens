import { z } from "zod";
import { duckDbErrorText } from "./duckdb-error.mjs";

/**
 * Contrato único entre a IA e o app.
 *
 * A IA devolve apenas um SELECT sobre a view `ceap`. Nada de DDL/DML:
 * o SQL é validado de novo no cliente antes de tocar o DuckDB.
 */
export const PlanSchema = z.object({
  inScope: z
    .boolean()
    .describe("false quando a pergunta não é sobre a CEAP / cota parlamentar."),
  sql: z
    .string()
    .max(4000)
    .nullable()
    .describe("Uma única consulta SELECT (ou WITH ... SELECT) sobre a view ceap. null se inScope=false."),
  title: z.string().min(3).max(140).describe("Título curto e neutro, no idioma da pergunta."),
  chartType: z.enum(["kpi", "line", "area", "bar", "table"]),
  xKey: z
    .string()
    .max(64)
    .nullable()
    .describe("Nome exato da coluna de categoria/eixo X no resultado do SQL."),
  yKey: z
    .string()
    .max(64)
    .nullable()
    .describe("Nome exato da coluna numérica principal no resultado do SQL."),
  interpretation: z
    .string()
    .max(400)
    .nullable()
    .describe("Uma frase qualitativa, sem números, sem juízo político."),
  followUps: z
    .object({
      pt: z.array(z.string().min(6).max(160)).max(4),
      en: z.array(z.string().min(6).max(160)).max(4),
    })
    .optional()
    .describe(
      "3 a 4 perguntas curtas de continuidade baseadas na pergunta atual, em português (pt) e em inglês (en), respondíveis na view ceap.",
    ),
});

export type PlanPayload = z.infer<typeof PlanSchema>;

export const AskSchema = z.object({
  question: z.string().min(2).max(500),
  lang: z.enum(["pt", "en"]).default("pt"),
  previousSql: z.string().max(4000).nullable().optional(),
  // Até 900 caracteres. Texto que não é erro do DuckDB vira null e não entra no prompt.
  previousError: z
    .string()
    .max(900)
    .nullable()
    .optional()
    .transform((value) => duckDbErrorText(value)),
});

export type AskPayload = z.infer<typeof AskSchema>;
