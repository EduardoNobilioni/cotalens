"use client";

import { useState } from "react";
import type { Analysis, Lang } from "@/lib/types";
import { derive } from "@/lib/analysis";
import { dict, fill } from "@/lib/i18n";
import { toCsv } from "@/lib/format";
import { displayInterpretation, displayTitle, initialPanel, sameCaption } from "@/lib/present";
import { ChartView } from "./chart-view";
import { DataTable } from "./data-table";

type Panel = "chart" | "table" | "sql";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

export function AnalysisCard({
  analysis,
  index,
  total,
  lang,
  onRetry,
  onJump,
}: {
  analysis: Analysis;
  index: number;
  total: number;
  lang: Lang;
  onRetry: () => void;
  onJump: (index: number) => void;
}) {
  const t = dict[lang];
  const { plan, result, error } = analysis;
  const derived = !error && result ? derive(result, plan, lang) : null;
  const [panel, setPanel] = useState<Panel>(() => {
    if (!derived || !result) return "chart";
    return initialPanel(plan.chartType, derived.xKey, derived.valueKeys.length, result.rows.length);
  });
  const [copied, setCopied] = useState(false);

  if (error || !result || !derived) {
    return (
      <section className="viz-card" id={`card-${analysis.id}`}>
        <div className="viz-head">
          <div className="viz-title-wrap">
            <h2 className="viz-title">
              <span className="viz-num">{pad(index)}</span>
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

  const title = displayTitle(plan.title, analysis.question);
  const note = displayInterpretation(plan.interpretation);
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
  const showChart = plan.chartType === "line" || plan.chartType === "area" || plan.chartType === "bar";

  const copySql = async () => {
    try {
      await navigator.clipboard.writeText(plan.sql);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  const exportCsv = () => {
    const csv = toCsv(result.columns, result.rows, lang);
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cotalens-${pad(index)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="viz-card" id={`card-${analysis.id}`} aria-labelledby={`viz-${analysis.id}`}>
      <div className="viz-head">
        <div className="viz-title-wrap">
          <h2 className="viz-title" id={`viz-${analysis.id}`}>
            <span className="viz-num">{pad(index)}</span>
            <span className="viz-title-text">{title}</span>
          </h2>
          {!sameCaption(title, analysis.question) && <p className="viz-subtitle">{analysis.question}</p>}
        </div>
        <span className="chart-type-tag">{chartTag}</span>
      </div>

      {(!plan.demo || touches2026 || usesLeadershipRule) && (
        <div className="meta-row" style={{ marginTop: 0, marginBottom: 12 }}>
          {!plan.demo && <span className="chip">{t.aiChip}</span>}
          {touches2026 && <span className="chip chip-warn">{t.provisionalChip}</span>}
          {usesLeadershipRule && <span className="chip">{t.leadershipNote}</span>}
        </div>
      )}

      <p className="viz-narrative">
        {derived.narrative}
        {note ? ` ${note}` : ""}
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

      <div className="card-tools">
        <div className="segmented" role="tablist" aria-label={t.viewAs}>
          <button
            type="button"
            role="tab"
            className="segmented-btn"
            aria-selected={panel === "chart"}
            onClick={() => setPanel("chart")}
          >
            {t.tabChart}
          </button>
          <button
            type="button"
            role="tab"
            className="segmented-btn tab-table"
            aria-selected={panel === "table"}
            onClick={() => setPanel("table")}
          >
            {t.tabTable}
          </button>
          <button
            type="button"
            role="tab"
            className="segmented-btn tab-sql"
            aria-selected={panel === "sql"}
            onClick={() => setPanel("sql")}
          >
            {t.tabSql}
          </button>
        </div>
        <div className="card-tool-actions">
          {total > 1 && (
            <div className="card-pager" aria-label={fill(t.seeChart, { n: pad(index) })}>
              <button
                type="button"
                className="index-step"
                disabled={index <= 1}
                aria-label={t.prev}
                onClick={() => onJump(index - 1)}
              >
                ‹
              </button>
              <span className="card-index-label">
                #{pad(index)} / #{pad(total)}
              </span>
              <button
                type="button"
                className="index-step"
                disabled={index >= total}
                aria-label={t.next}
                onClick={() => onJump(index + 1)}
              >
                ›
              </button>
            </div>
          )}
          <button type="button" className="btn btn-ghost" onClick={copySql}>
            {copied ? t.copied : t.copySql}
          </button>
          <button type="button" className="btn btn-ghost" onClick={exportCsv}>
            {t.exportCsv}
          </button>
        </div>
      </div>

      <div hidden={panel !== "chart"}>
        {panel === "chart" && showChart && (
          <ChartView
            result={result}
            chartType={plan.chartType as "line" | "area" | "bar"}
            xKey={derived.xKey}
            valueKeys={derived.valueKeys}
            lang={lang}
          />
        )}
        {panel === "chart" && !showChart && <p className="chart-empty">{t.numbersAbove}</p>}
      </div>

      {/* A tabela fica no DOM para a conferência, mas some da tela fora da aba. */}
      <div hidden={panel !== "table"}>
        <DataTable columns={result.columns} rows={result.rows} lang={lang} moneyKeys={derived.valueKeys} />
      </div>

      <div hidden={panel !== "sql"}>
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

      <div className="viz-footer">
        <div className="viz-footer-bar">
          <span className="viz-source-note">
            <span className="dot" aria-hidden="true" />
            {t.sourceNote}
          </span>
        </div>
      </div>
    </section>
  );
}
