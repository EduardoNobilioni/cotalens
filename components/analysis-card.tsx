"use client";

import { useState } from "react";
import type { Analysis, Lang } from "@/lib/types";
import { derive } from "@/lib/analysis";
import { dict } from "@/lib/i18n";
import { ChartView } from "./chart-view";
import { DataTable } from "./data-table";
import { ChevronIcon } from "./controls";

export function AnalysisCard({
  analysis,
  index,
  lang,
  onRetry,
}: {
  analysis: Analysis;
  index: number;
  lang: Lang;
  onRetry: () => void;
}) {
  const t = dict[lang];
  const [open, setOpen] = useState(false);
  const { plan, result, error } = analysis;

  if (error || !result) {
    return (
      <section className="viz-card">
        <div className="viz-head">
          <div className="viz-title-wrap">
            <h2 className="viz-title">
              <span className="viz-num">{String(index).padStart(2, "0")}</span>
              {t.errorTitle}
            </h2>
            <p className="viz-subtitle">{analysis.question}</p>
          </div>
        </div>
        <div className="error-card">{error ?? t.errorGeneric}</div>
        <div className="viz-footer">
          <div className="viz-footer-bar">
            <span className="viz-source-note">{t.errorTitle}</span>
            <button type="button" className="btn btn-ghost" onClick={onRetry}>
              {t.retry}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const derived = derive(result, plan, lang);
  const chartTag =
    plan.chartType === "line"
      ? t.chartLine
      : plan.chartType === "area"
        ? t.chartArea
        : plan.chartType === "bar"
          ? t.chartBar
          : plan.chartType === "table"
            ? t.chartTable
            : t.chartKpi;

  const touches2026 = /2026/.test(plan.sql);
  const usesLeadershipRule = /is_lideranca/i.test(plan.sql);

  return (
    <section className="viz-card" aria-labelledby={`viz-${analysis.id}`}>
      <div className="viz-head">
        <div className="viz-title-wrap">
          <h2 className="viz-title" id={`viz-${analysis.id}`}>
            <span className="viz-num">{String(index).padStart(2, "0")}</span>
            <span className="viz-title-text">{plan.title}</span>
          </h2>
          <p className="viz-subtitle">{analysis.question}</p>
        </div>
        <span className="chart-type-tag">{chartTag}</span>
      </div>

      <div className="meta-row" style={{ marginTop: 0, marginBottom: 12 }}>
        {plan.demo ? (
          <span className="chip chip-accent">{t.demoChip}</span>
        ) : (
          <span className="chip">{t.aiChip}</span>
        )}
        {touches2026 && <span className="chip chip-warn">{t.provisionalChip}</span>}
        {usesLeadershipRule && <span className="chip">{t.leadershipNote}</span>}
      </div>

      <p className="viz-narrative">
        {derived.narrative}
        {plan.interpretation ? ` ${plan.interpretation}` : ""}
      </p>

      <div className="kpi-grid">
        {derived.kpis.map((kpi, kpiIndex) => (
          <div className="kpi" key={`${kpi.label}-${kpiIndex}`}>
            <div className="kpi-label">{kpi.label}</div>
            <div className="kpi-value">{kpi.value}</div>
            {kpi.sub && <div className="kpi-sub">{kpi.sub}</div>}
          </div>
        ))}
      </div>

      {plan.chartType !== "table" && plan.chartType !== "kpi" && (
        <ChartView
          result={result}
          chartType={plan.chartType}
          xKey={derived.xKey}
          valueKeys={derived.valueKeys}
          lang={lang}
        />
      )}

      <DataTable columns={result.columns} rows={result.rows} lang={lang} moneyKeys={derived.valueKeys} />

      <div className="viz-footer">
        <div className="viz-footer-bar">
          <span className="viz-source-note">
            <span className="dot" aria-hidden="true" />
            {t.sourceNote}
          </span>
          <button
            type="button"
            className="inspect-toggle"
            aria-expanded={open}
            aria-controls={`inspect-${analysis.id}`}
            onClick={() => setOpen((value) => !value)}
          >
            {t.inspect}
            <ChevronIcon />
          </button>
        </div>

        {open && (
          <div className="inspect-drawer" id={`inspect-${analysis.id}`}>
            <div>
              <div className="inspect-label">{t.executedSql}</div>
              <pre className="inspect-sql">{plan.sql}</pre>
              <div className="meta-row">
                <span className="chip">
                  {result.rows.length} {t.rowsReturned}
                </span>
                <span className="chip">
                  {result.ms} ms · {t.execTime}
                </span>
                <span className="chip">{t.sqlCap}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
