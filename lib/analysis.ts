import type { AnalysisPlan, Lang, QueryResult, Row } from "./types";
import { dict, fill } from "./i18n";
import {
  currency,
  displayName,
  isCountKey,
  labelColumns,
  number,
  numericColumns,
  percent,
  periodLabel,
  topRow,
} from "./format";

export interface DerivedKpi {
  label: string;
  value: string;
  sub?: string;
}

export interface Derived {
  kpis: DerivedKpi[];
  narrative: string;
  valueKeys: string[];
  primaryKey: string | null;
  xKey: string | null;
  isTime: boolean;
}

function groupWord(xKey: string | null, isTime: boolean, lang: Lang): string {
  const t = dict[lang];
  if (isTime) return t.periodsLabel;
  const key = (xKey ?? "").toLowerCase();
  if (key.includes("categoria") || key.includes("descricao")) return t.categories;
  if (key.includes("partido")) return t.parties;
  if (key === "uf" || key.includes("estado")) return t.states;
  if (key.includes("fornecedor")) return t.suppliers;
  return t.groupsLabel;
}

function firstLabel(row: Row | null, keys: string[]): string {
  if (!row) return "";
  for (const key of keys) {
    const value = row[key];
    if (typeof value === "string" && value.trim()) return value.trim().replace(/[\s.,;:]+$/, "");
  }
  return "";
}

export function derive(result: QueryResult, plan: AnalysisPlan, lang: Lang): Derived {
  const t = dict[lang];
  const { rows, columns } = result;
  const numeric = numericColumns(rows, columns);
  const measures = numeric.filter((key) => !isCountKey(key));
  const isTime = plan.chartType === "line" || plan.chartType === "area";
  const labels = labelColumns(rows, columns);

  const xKey = plan.xKey && columns.includes(plan.xKey) ? plan.xKey : labels[0] ?? null;

  let valueKeys: string[];
  if (isTime) {
    valueKeys = (measures.length ? measures : numeric).slice(0, 5);
  } else if (plan.yKey && numeric.includes(plan.yKey)) {
    valueKeys = [plan.yKey];
  } else if (measures.length) {
    valueKeys = [measures[0]];
  } else {
    valueKeys = numeric.slice(0, 1);
  }

  const primaryKey = valueKeys[0] ?? null;

  let total = 0;
  for (const key of valueKeys) {
    for (const row of rows) {
      const value = row[key];
      if (typeof value === "number") total += value;
    }
  }

  const peak = primaryKey ? topRow(rows, primaryKey) : { row: null, value: 0 };
  const rawPeak = firstLabel(peak.row, xKey ? [xKey, ...labels] : labels);
  const peakLabel = !rawPeak || isTime ? rawPeak : displayName(rawPeak, lang);
  const average = rows.length > 0 ? total / rows.length : 0;
  const noun = groupWord(xKey, isTime, lang);

  const kpis: DerivedKpi[] = [
    {
      label: t.kpiTotal,
      value: currency(total, lang, true),
      sub: `${number(rows.length, lang)} ${noun.toLocaleLowerCase(lang === "pt" ? "pt-BR" : "en-US")}`,
    },
    {
      label: peak.value < 0 ? t.kpiPeakNegative : t.kpiPeak,
      value: currency(peak.value, lang, true),
      sub: peakLabel || undefined,
    },
    {
      label: t.kpiAverage,
      value: currency(average, lang, true),
    },
    isTime
      ? { label: t.kpiSeries, value: number(valueKeys.length, lang) }
      : { label: noun, value: number(rows.length, lang) },
  ];

  let narrative: string;
  if (isTime) {
    narrative = fill(t.narrativePeriod, {
      n: number(rows.length, lang),
      total: currency(total, lang),
    });
    if (peakLabel) {
      narrative += ` ${fill(t.narrativePeak, {
        name: periodLabel(peakLabel, lang),
        value: currency(peak.value, lang),
      })}`;
    }
  } else {
    const nounLower = noun.toLocaleLowerCase(lang === "pt" ? "pt-BR" : "en-US");
    narrative = fill(t.narrativeTotal, {
      total: currency(total, lang),
      n: number(rows.length, lang),
    }).replace(` ${t.groups}`, ` ${nounLower}`);
    if (peakLabel) {
      const share = total !== 0 ? peak.value / total : 0;
      narrative += ` ${fill(t.narrativeTop, {
        name: peakLabel,
        value: currency(peak.value, lang),
        pct: percent(share, lang),
      })}`;
    }
  }

  return { kpis, narrative, valueKeys, primaryKey, xKey, isTime };
}
