export type ChartType = "kpi" | "line" | "area" | "bar" | "table";

export type ValueFormat = "currency" | "number" | "percent";

export type Lang = "pt" | "en";

export interface AnalysisPlan {
  /** Título curto, já no idioma da pergunta. */
  title: string;
  /** SQL gerado pela IA (ou pronto no modo demo). Sempre validado no cliente. */
  sql: string;
  chartType: ChartType;
  /** Coluna do eixo X / categoria. */
  xKey: string | null;
  /** Coluna de valor principal. */
  yKey: string | null;
  /** Frase qualitativa opcional. Nunca contém números: os números vêm dos dados. */
  interpretation: string | null;
  /** 3 a 4 perguntas de continuidade sugeridas para o mesmo recorte, no idioma da pergunta. */
  followUps?: string[];
  /** As mesmas sugestões em português e inglês, para trocar de idioma sem nova chamada. */
  followUpsByLang?: Partial<Record<Lang, string[]>>;
  /** true quando o plano veio do cache local (modo demo). */
  demo?: boolean;
}

export type Row = Record<string, unknown>;

export interface QueryResult {
  columns: string[];
  rows: Row[];
  ms: number;
}

export interface Analysis {
  id: string;
  plan: AnalysisPlan;
  question: string;
  result: QueryResult | null;
  error: string | null;
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "agent";
  text: string;
  /** Card da prancha que esta resposta abriu. */
  cardId?: string;
}
