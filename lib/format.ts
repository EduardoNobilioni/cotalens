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
const NAME_COL = /(categoria|descricao|descrição|fornecedor|nome|txnome)/i;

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
  const text = String(value);
  return NAME_COL.test(key) ? displayName(text, lang) : text;
}

const PT_SMALL = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "para", "com", "por", "a", "o", "as", "os",
  "ou", "no", "na", "nos", "nas", "ao", "aos", "um", "uma",
]);
const EN_SMALL = new Set(["of", "the", "and", "or", "for", "in", "on", "to", "a", "an"]);

/** Nomes crus da CEAP (CAIXA ALTA, ponto solto, vírgula colada) viram Title Case. */
export function displayName(raw: unknown, lang: Lang): string {
  const original = String(raw ?? "").replace(/\s+/g, " ").trim();
  if (!original) return "";
  if (/^[A-Z0-9]{1,6}$/.test(original)) return original;
  if (/^\d{4}-\d{2}$/.test(original)) return periodLabel(original, lang);

  const text = original
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/([,;:])(?=\S)/g, "$1 ")
    .replace(/\.(?=\s|$)/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const letters = text.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ]/g, "");
  if (letters.length < 4) return text;
  const uppers = letters.replace(/[^A-ZÁÉÍÓÚÂÊÔÃÕÇÀÈÌÒÙÄËÏÖÜ]/g, "");
  if (uppers.length / letters.length < 0.6) return text;

  const locale = lang === "pt" ? "pt-BR" : "en-US";
  const small = lang === "pt" ? PT_SMALL : EN_SMALL;
  return text
    .split(" ")
    .map((word, index) => {
      const lower = word.toLocaleLowerCase(locale);
      const bare = lower.replace(/[^a-zà-ÿ]/gi, "");
      if (index > 0 && small.has(bare)) return lower;
      if (bare.length > 0 && bare.length <= 3 && word === word.toLocaleUpperCase(locale)) return word;
      return lower.charAt(0).toLocaleUpperCase(locale) + lower.slice(1);
    })
    .join(" ");
}

const COLUMN_LABELS: Record<string, Record<Lang, string>> = {
  categoria: { pt: "Categoria", en: "Category" },
  lancamentos: { pt: "Lançamentos", en: "Records" },
  total: { pt: "Total", en: "Total" },
  periodo: { pt: "Período", en: "Period" },
  divulgacao: { pt: "Divulgação", en: "Publicity" },
  passagens: { pt: "Passagens", en: "Airfare" },
  uf: { pt: "UF", en: "State" },
  deputados: { pt: "Deputados", en: "Lawmakers" },
  media_por_deputado: { pt: "Média por deputado", en: "Average per lawmaker" },
  partido: { pt: "Partido", en: "Party" },
  documento: { pt: "Documento", en: "Tax ID" },
  fornecedor: { pt: "Fornecedor", en: "Supplier" },
  notas: { pt: "Notas", en: "Invoices" },
  estornos: { pt: "Estornos", en: "Refunds" },
  glosas: { pt: "Glosas", en: "Write-offs" },
  total_liquido: { pt: "Total líquido", en: "Net total" },
  ano_inicial: { pt: "Ano inicial", en: "First year" },
  ano_final: { pt: "Ano final", en: "Last year" },
};

export function columnLabel(key: string, lang: Lang): string {
  const known = COLUMN_LABELS[key.toLowerCase()];
  if (known) return known[lang];
  const locale = lang === "pt" ? "pt-BR" : "en-US";
  return key.replace(/_/g, " ").replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase(locale));
}

/**
 * Fórmula de planilha: o primeiro caractere, depois de espaço, tabulação ou
 * quebra de linha, é = + - ou @. Vale para cabeçalho e para célula de texto.
 */
const FORMULA_START = /^[\s\t\r\n]*[=+\-@]/;

function neutralizeFormula(text: string): string {
  return FORMULA_START.test(text) ? `' ${text}` : text;
}

function csvEscape(text: string): string {
  const safe = neutralizeFormula(text);
  if (/[",\r\n\t]/.test(safe) || safe.startsWith("'")) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

/** CSV com aspas. Cabeçalho e texto que parecem fórmula ganham o prefixo `' `. Números ficam números. */
export function toCsv(columns: string[], rows: Row[], lang: Lang): string {
  const header = columns.map((column) => csvEscape(columnLabel(column, lang))).join(",");
  const body = rows.map((row) =>
    columns
      .map((column) => {
        const value = row[column];
        if (typeof value === "number" && Number.isFinite(value)) return String(value);
        if (typeof value === "boolean") return value ? "true" : "false";
        if (value === null || value === undefined) return "";
        return csvEscape(String(value));
      })
      .join(","),
  );
  return [header, ...body].join("\r\n");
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
