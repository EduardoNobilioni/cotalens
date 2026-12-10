import type { Lang, Row } from "./types";

export const locale = (lang: Lang) => (lang === "pt" ? "pt-BR" : "en-US");

export function currency(value: number, lang: Lang, compact = false): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale(lang), {
    style: "currency",
    currency: "BRL",
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: compact ? 1 : 2,
    minimumFractionDigits: compact ? 0 : 2,
  }).format(value);
}

export function number(value: number, lang: Lang): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale(lang)).format(value);
}

export function percent(value: number, lang: Lang, digits = 1): string {
  if (!Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale(lang), {
    style: "percent",
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

/** "2025-03" -> "mar/25" (pt) ou "Mar 25" (en) */
export function periodLabel(value: unknown, lang: Lang): string {
  const text = String(value ?? "");
  const match = text.match(/^(\d{4})-(\d{1,2})$/);
  if (!match) return text;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  const formatted = new Intl.DateTimeFormat(locale(lang), { month: "short", year: "2-digit", timeZone: "UTC" })
    .format(date)
    .replace(".", "");
  return formatted;
}

/** Formata qualquer célula: número vira moeda quando a coluna é monetária. */
export function cell(value: unknown, key: string, lang: Lang, moneyKeys?: Set<string> | string[]): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "number") {
    if (moneyKeys ? (Array.isArray(moneyKeys) ? moneyKeys.includes(key) : moneyKeys.has(key)) : isMoneyKey(key)) {
      return currency(value, lang);
    }
    if (isPercentKey(key)) return percent(value / 100, lang, 1);
    return number(value, lang);
  }
  if (typeof value === "boolean") return value ? (lang === "pt" ? "Sim" : "Yes") : lang === "pt" ? "Não" : "No";
  return String(value);
}

export function isMoneyKey(key: string): boolean {
  return /(total|valor|vlr|media|média|gasto|estorno|glosa|montante|pico|soma|recebido)/i.test(key);
}

export function isPercentKey(key: string): boolean {
  return /(pct|percent|participa|share|partic)/i.test(key);
}

const COUNT_RE = /^(deputados|deputado|notas|lancamentos|lançamentos|registros|qtd|quantidade|meses|periodos|períodos|count|lawmakers|records|rows)$/i;

export function isCountKey(key: string): boolean {
  return COUNT_RE.test(key) || /^(n_|num_|count_|qtd_)/i.test(key);
}

export function numericColumns(rows: Row[], columns: string[]): string[] {
  return columns.filter((col) => {
    let seen = 0;
    for (const row of rows) {
      const value = row[col];
      if (value === null || value === undefined) continue;
      if (typeof value !== "number") return false;
      seen += 1;
    }
    return seen > 0;
  });
}

export function labelColumns(rows: Row[], columns: string[]): string[] {
  return columns.filter((col) => rows.some((row) => typeof row[col] === "string"));
}

export function sum(rows: Row[], key: string): number {
  return rows.reduce((acc, row) => {
    const value = row[key];
    return acc + (typeof value === "number" ? value : 0);
  }, 0);
}

export function topRow(rows: Row[], key: string): { row: Row | null; value: number } {
  let best: Row | null = null;
  let bestValue = 0;
  let bestAbs = -1;
  for (const row of rows) {
    const value = row[key];
    if (typeof value === "number" && Math.abs(value) > bestAbs) {
      bestAbs = Math.abs(value);
      bestValue = value;
      best = row;
    }
  }
  return { row: best, value: bestValue };
}
