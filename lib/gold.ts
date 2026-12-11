import type { AnalysisPlan, Lang } from "./types";

export interface GoldEntry {
  id: string;
  question: Record<Lang, string>;
  plan: Record<Lang, AnalysisPlan>;
}

/**
 * As 6 perguntas de ouro do PRD.
 *
 * Elas são o cache do modo demo (zero requisições de IA) e a suíte de
 * verificação manual. O SQL é escrito à mão, então também serve de
 * referência de estilo para o que a IA deve produzir.
 */

const CATEGORIES_2025 = `
SELECT txtDescricao                       AS categoria,
       ROUND(SUM(vlrLiquido), 2)          AS total,
       COUNT(*)                           AS lancamentos
FROM ceap
WHERE ano = 2025
GROUP BY txtDescricao
ORDER BY total DESC
LIMIT 8`;

const MONTHLY_COMPARISON = `
SELECT ano || '-' || printf('%02d', mes) AS periodo,
       ROUND(SUM(CASE WHEN txtDescricao LIKE 'DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR%' THEN vlrLiquido ELSE 0 END), 2) AS divulgacao,
       ROUND(SUM(CASE WHEN txtDescricao LIKE 'PASSAGEM AÉREA%' THEN vlrLiquido ELSE 0 END), 2)                                  AS passagens
FROM ceap
WHERE ano IN (2025, 2026)
GROUP BY periodo
ORDER BY periodo`;

const STATES_2025 = `
SELECT sgUF                                          AS uf,
       ROUND(SUM(vlrLiquido), 2)                     AS total,
       COUNT(DISTINCT ideCadastro)                   AS deputados,
       ROUND(SUM(vlrLiquido) / COUNT(DISTINCT ideCadastro), 2) AS media_por_deputado
FROM ceap
WHERE ano = 2025
  AND is_lideranca = false
  AND sgUF IN ('SP', 'RJ', 'MG', 'BA', 'RS')
GROUP BY sgUF
ORDER BY total DESC`;

const PARTIES_2025 = `
SELECT sgPartido                                     AS partido,
       ROUND(SUM(vlrLiquido), 2)                     AS total,
       COUNT(DISTINCT ideCadastro)                   AS deputados,
       ROUND(SUM(vlrLiquido) / COUNT(DISTINCT ideCadastro), 2) AS media_por_deputado
FROM ceap
WHERE ano = 2025
  AND is_lideranca = false
GROUP BY sgPartido
ORDER BY total DESC
LIMIT 10`;

const SUPPLIERS_2025 = `
SELECT COALESCE(txtCNPJCPF, txtFornecedor) AS documento,
       MAX(txtFornecedor)                  AS fornecedor,
       ROUND(SUM(vlrLiquido), 2)           AS total,
       COUNT(*)                            AS notas
FROM ceap
WHERE ano = 2025
  AND vlrLiquido > 0
GROUP BY documento
ORDER BY total DESC
LIMIT 10`;

const REFUNDS_2025 = `
SELECT ano || '-' || printf('%02d', mes)                                   AS periodo,
       ROUND(SUM(CASE WHEN is_estorno THEN vlrLiquido ELSE 0 END), 2)      AS estornos,
       ROUND(SUM(vlrGlosa), 2)                                             AS glosas
FROM ceap
WHERE ano = 2025
GROUP BY periodo
ORDER BY periodo`;

export const GOLD: GoldEntry[] = [
  {
    id: "categories",
    question: {
      pt: "Quais foram as 8 maiores categorias de despesa da CEAP em 2025?",
      en: "What were the top 8 CEAP expense categories in 2025?",
    },
    plan: {
      pt: {
        title: "As 8 maiores categorias em 2025",
        sql: CATEGORIES_2025,
        chartType: "bar",
        xKey: "categoria",
        yKey: "total",
        interpretation: "Divulgação parlamentar e locação de veículos puxam o topo do ranking.",
        followUps: [
          "Quais foram as 5 maiores categorias de despesa em 2026?",
          "Como a média por deputado varia entre as 8 categorias do topo?",
          "Quais fornecedores puxam a categoria de divulgação parlamentar em 2025?",
          "Quanto cada UF gastou com combustíveis em 2025?",
        ],
        demo: true,
      },
      en: {
        title: "Top 8 expense categories in 2025",
        sql: CATEGORIES_2025,
        chartType: "bar",
        xKey: "categoria",
        yKey: "total",
        interpretation: "Parliamentary publicity and vehicle leasing lead the ranking.",
        followUps: [
          "Which were the top 5 expense categories in 2026?",
          "How does the per-lawmaker average vary across the top 8 categories?",
          "Which suppliers drive the parliamentary publicity category in 2025?",
          "How much did each state spend on fuel in 2025?",
        ],
        demo: true,
      },
    },
  },
  {
    id: "monthly",
    question: {
      pt: "Compare a evolução mensal dos gastos com divulgação parlamentar e passagens aéreas em 2025 e 2026.",
      en: "Compare the monthly trend of parliamentary publicity and airfare spending across 2025 and 2026.",
    },
    plan: {
      pt: {
        title: "Divulgação e passagens, mês a mês",
        sql: MONTHLY_COMPARISON,
        chartType: "line",
        xKey: "periodo",
        yKey: null,
        interpretation: "As duas curvas mostram o ritmo de execução em cada mês do recorte.",
        followUps: [
          "Qual mês teve o maior gasto com passagens aéreas em 2025?",
          "Como a divulgação parlamentar evoluiu por UF em 2025?",
          "Quais partidos mais gastaram com passagens aéreas em 2025?",
          "Quantos lançamentos de passagens aéreas houve por mês em 2025?",
        ],
        demo: true,
      },
      en: {
        title: "Publicity and airfare, month by month",
        sql: MONTHLY_COMPARISON,
        chartType: "line",
        xKey: "periodo",
        yKey: null,
        interpretation: "Both curves show the execution pace in each month of the slice.",
        followUps: [
          "Which month had the highest airfare spending in 2025?",
          "How did parliamentary publicity evolve by state in 2025?",
          "Which parties spent the most on airfare in 2025?",
          "How many airfare entries were recorded per month in 2025?",
        ],
        demo: true,
      },
    },
  },
  {
    id: "states",
    question: {
      pt: "Compare o gasto total e a média por deputado entre SP, RJ, MG, BA e RS em 2025.",
      en: "Compare total spending and average per lawmaker across SP, RJ, MG, BA, and RS in 2025.",
    },
    plan: {
      pt: {
        title: "SP, RJ, MG, BA e RS em 2025",
        sql: STATES_2025,
        chartType: "bar",
        xKey: "uf",
        yKey: "total",
        interpretation: "A média por deputado normaliza o tamanho das bancadas estaduais.",
        followUps: [
          "Quais foram as 10 UFs com maior gasto total em 2025?",
          "Qual dessas cinco UFs teve o maior número de lançamentos em 2025?",
          "Como SP, RJ, MG, BA e RS gastaram em cada categoria em 2025?",
          "Qual é a média por deputado das 27 UFs em 2025?",
        ],
        demo: true,
      },
      en: {
        title: "SP, RJ, MG, BA and RS in 2025",
        sql: STATES_2025,
        chartType: "bar",
        xKey: "uf",
        yKey: "total",
        interpretation: "The per-lawmaker average normalizes the size of each state caucus.",
        followUps: [
          "Which 10 states had the highest total spending in 2025?",
          "Which of these five states had the most expense entries in 2025?",
          "How did SP, RJ, MG, BA and RS spend in each category in 2025?",
          "What is the per-lawmaker average across all 27 states in 2025?",
        ],
        demo: true,
      },
    },
  },
  {
    id: "parties",
    question: {
      pt: "Quais os 10 partidos com maior gasto total na CEAP em 2025, e qual a média por deputado em cada um?",
      en: "Which 10 parties had the highest total CEAP spending in 2025, and what is the average per lawmaker?",
    },
    plan: {
      pt: {
        title: "Os 10 partidos com maior gasto em 2025",
        sql: PARTIES_2025,
        chartType: "bar",
        xKey: "partido",
        yKey: "total",
        interpretation: "O total cresce com a bancada; a média por deputado compara partidos de tamanhos diferentes.",
        followUps: [
          "Qual partido teve a maior média por deputado em 2025?",
          "Quais categorias concentram o gasto dos 5 maiores partidos em 2025?",
          "Como o gasto dos 10 maiores partidos variou mês a mês em 2025?",
          "Quais fornecedores atendem os partidos que mais gastam em 2025?",
        ],
        demo: true,
      },
      en: {
        title: "Top 10 parties by spending in 2025",
        sql: PARTIES_2025,
        chartType: "bar",
        xKey: "partido",
        yKey: "total",
        interpretation: "Totals grow with caucus size; the per-lawmaker average compares parties of different sizes.",
        followUps: [
          "Which party had the highest per-lawmaker average in 2025?",
          "Which categories concentrate the spending of the top 5 parties in 2025?",
          "How did spending by the top 10 parties change month by month in 2025?",
          "Which suppliers serve the parties that spend the most in 2025?",
        ],
        demo: true,
      },
    },
  },
  {
    id: "suppliers",
    question: {
      pt: "Quais os 10 fornecedores que mais receberam recursos da CEAP em 2025, agrupados por CNPJ?",
      en: "Which 10 suppliers received the most CEAP funds in 2025, grouped by tax ID (CNPJ)?",
    },
    plan: {
      pt: {
        title: "Os 10 maiores fornecedores de 2025",
        sql: SUPPLIERS_2025,
        chartType: "bar",
        xKey: "fornecedor",
        yKey: "total",
        interpretation: "O agrupamento por CNPJ junta notas do mesmo fornecedor com grafias diferentes.",
        followUps: [
          "Quais categorias esses fornecedores mais cobram em 2025?",
          "Quais deputados mais gastaram com os 10 maiores fornecedores em 2025?",
          "Quanto os 10 maiores fornecedores receberam por UF em 2025?",
          "Qual foi o valor médio por nota dos 10 maiores fornecedores em 2025?",
        ],
        demo: true,
      },
      en: {
        title: "Top 10 suppliers in 2025",
        sql: SUPPLIERS_2025,
        chartType: "bar",
        xKey: "fornecedor",
        yKey: "total",
        interpretation: "Grouping by tax ID merges the same supplier across different spellings.",
        followUps: [
          "Which categories do these suppliers charge the most for in 2025?",
          "Which lawmakers spent the most with the top 10 suppliers in 2025?",
          "How much did the top 10 suppliers receive per state in 2025?",
          "What was the average value per invoice for the top 10 suppliers in 2025?",
        ],
        demo: true,
      },
    },
  },
  {
    id: "refunds",
    question: {
      pt: "Qual foi o volume mensal de estornos (valores negativos) e glosas na CEAP em 2025?",
      en: "What was the monthly volume of refunds (negative values) and deductions in CEAP during 2025?",
    },
    plan: {
      pt: {
        title: "Estornos e glosas mês a mês em 2025",
        sql: REFUNDS_2025,
        chartType: "line",
        xKey: "periodo",
        yKey: null,
        interpretation: "Estornos aparecem como valores negativos; glosas reduzem o valor pago antes do débito.",
        followUps: [
          "Quais categorias concentram os estornos de 2025?",
          "Quais deputados tiveram mais estornos em 2025?",
          "Como estornos e glosas evoluíram por UF em 2025?",
          "Qual foi a proporção entre glosas e valor bruto em 2025?",
        ],
        demo: true,
      },
      en: {
        title: "Refunds and deductions by month in 2025",
        sql: REFUNDS_2025,
        chartType: "line",
        xKey: "periodo",
        yKey: null,
        interpretation: "Refunds appear as negative values; deductions reduce the amount before it is charged.",
        followUps: [
          "Which categories concentrate the refunds of 2025?",
          "Which lawmakers had the most refunds in 2025?",
          "How did refunds and deductions evolve by state in 2025?",
          "What was the ratio between deductions and gross value in 2025?",
        ],
        demo: true,
      },
    },
  },
];

/** Normaliza para comparar a pergunta com o cache do modo demo. */
export function normalizeQuestion(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function findGold(question: string, lang: Lang): GoldEntry | null {
  const target = normalizeQuestion(question);
  for (const entry of GOLD) {
    if (normalizeQuestion(entry.question[lang]) === target) return entry;
    if (normalizeQuestion(entry.question[lang === "pt" ? "en" : "pt"]) === target) return entry;
  }
  return null;
}
