import type { AnalysisPlan, Lang, QueryResult, Row } from "./types";
import { dict, fill } from "./i18n";
import {
  currency,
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
  const peakLabel = firstLabel(peak.row, xKey ? [xKey, ...labels] : labels);
  const average = rows.length > 0 ? total / rows.length : 0;

  const kpis: DerivedKpi[] = [
    {
      label: t.kpiTotal,
      value: currency(total, lang, true),
      sub: `${number(rows.length, lang)} ${isTime ? t.periods : t.lines}`,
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
      : { label: t.kpiRows, value: number(rows.length, lang) },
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
    narrative = fill(t.narrativeTotal, {
      total: currency(total, lang),
      n: number(rows.length, lang),
    });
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
