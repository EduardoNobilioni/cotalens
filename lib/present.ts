/** Texto visível do cartão e decisões de eixo que não dependem do gráfico. */

const JUNK_TITLE = /^(topo|top|total|grafico|gráfico|chart|uf|ufs|categoria|partido)\.?$/i;

function wordsOf(value: string): string[] {
  return value
    .replace(/[.!?…]+$/g, "")
    .split(/\s+/)
    .filter(Boolean);
}

function clip(value: string): string {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > 140 ? `${clean.slice(0, 139).trimEnd()}…` : clean;
}

/** Título curto demais ou apelido de coluna vira a pergunta, legível. */
export function displayTitle(title: string, question: string): string {
  const clean = clip(title);
  const words = wordsOf(clean);
  const usable = words.length >= 3 && clean.length >= 12 && !JUNK_TITLE.test(clean);
  if (usable) return clean;

  const asked = clip(question);
  if (asked.length >= 8) {
    return asked.charAt(0).toLocaleUpperCase("pt-BR") + asked.slice(1);
  }
  return clean || asked;
}

/** Frase solta de uma palavra (ex.: "topo.") não entra na narrativa. */
export function displayInterpretation(text: string | null | undefined): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  const words = wordsOf(clean);
  if (words.length < 4 || clean.length < 24 || JUNK_TITLE.test(clean)) return null;
  return clean;
}

export function sameCaption(title: string, question: string): boolean {
  const norm = (value: string) =>
    value
      .replace(/[.!?…]+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleLowerCase("pt-BR");
  return norm(title) === norm(question);
}

/** Sem eixo desenhável, a aba inicial é a tabela, onde as linhas estão. */
export function initialPanel(
  chartType: string,
  xKey: string | null,
  valueKeyCount: number,
  rowCount: number,
): "chart" | "table" {
  const drawable = chartType === "line" || chartType === "area" || chartType === "bar";
  if (drawable && xKey && valueKeyCount > 0 && rowCount > 0) return "chart";
  return "table";
}

/** 0 = todos os rótulos. O padrão do Recharts esconde a metade quando a faixa é baixa. */
export const CATEGORY_TICK_INTERVAL = 0;

/** Altura do gráfico de barras: uma faixa por categoria, mais alta se o nome quebra linha. */
export function barChartHeight(labels: string[], compact: boolean): number {
  const limit = compact ? 17 : 26;
  const wraps = labels.some((label) => label.trim().length > limit);
  const band = wraps ? 46 : 32;
  return Math.max(240, labels.length * band + 48);
}

export function seriesTickPlan(count: number): { interval: number; angle: number; axisHeight: number } {
  if (count <= 8) return { interval: 0, angle: 0, axisHeight: 30 };
  if (count <= 24) return { interval: 0, angle: -32, axisHeight: 54 };
  const every = Math.ceil(count / 12);
  return { interval: Math.max(0, every - 1), angle: -32, axisHeight: 54 };
}
