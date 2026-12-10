"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Lang, QueryResult } from "@/lib/types";
import { currency, isMoneyKey, isPercentKey, number, periodLabel, percent } from "@/lib/format";
import { useMaxWidth } from "./use-narrow";

const SERIES = ["var(--series-1)", "var(--series-2)", "var(--series-3)", "var(--series-4)", "var(--series-5)"];

interface TooltipRow {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

function TooltipBox({
  active,
  payload,
  label,
  lang,
  money,
  xKey,
}: {
  active?: boolean;
  payload?: TooltipRow[];
  label?: string | number;
  lang: Lang;
  money: boolean;
  xKey: string | null;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const heading = xKey && /periodo|mes|mês/i.test(xKey) ? periodLabel(label ?? "", lang) : label;

  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-label">{String(heading ?? "")}</div>
      {payload.map((item, index) => {
        const raw = typeof item.value === "number" ? item.value : Number(item.value ?? 0);
        const key = String(item.dataKey ?? item.name ?? "");
        const text = isPercentKey(key)
          ? percent(raw / 100, lang)
          : money
            ? currency(raw, lang)
            : number(raw, lang);
        return (
          <div className="chart-tooltip-row" key={`${key}-${index}`}>
            <span style={{ color: item.color }}>{prettySeries(String(item.name ?? key))}</span>
            <span>{text}</span>
          </div>
        );
      })}
    </div>
  );
}

export function prettySeries(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/Pct/g, "%")
    .replace(/Vlr/g, "Valor");
}

function axisMoney(value: number, lang: Lang): string {
  return currency(value, lang, true);
}

/** Quebra rótulos longos de categoria em até duas linhas no eixo Y. */
function wrapLabel(raw: string, max = 26): string[] {
  const clean = raw.replace(/\s+/g, " ").replace(/[\s.,;]+$/, "").trim();
  if (clean.length <= max) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= max) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === 1) break;
    }
  }
  if (current) lines.push(current);

  const out = lines.slice(0, 2);
  if (out.length === 2 && words.join(" ").length > out[0].length + out[1].length + 1) {
    out[1] = `${out[1].slice(0, max - 1)}…`;
  }
  return out;
}

interface TickProps {
  x?: number;
  y?: number;
  payload?: { value?: string | number };
  max?: number;
}

function WrappedTick({ x = 0, y = 0, payload, max = 26 }: TickProps) {
  const lines = wrapLabel(String(payload?.value ?? ""), max);
  return (
    <g transform={`translate(${x},${y})`}>
      <text x={0} y={0} textAnchor="end" fill="var(--md-on-surface-variant)" fontSize={10.5}>
        {lines.map((line, index) => (
          <tspan
            key={`${line}-${index}`}
            x={0}
            dy={lines.length === 1 ? "0.32em" : index === 0 ? "-0.1em" : "1.1em"}
          >
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}

function SeriesLegend({ keys }: { keys: string[] }) {
  if (keys.length < 2) return null;
  return (
    <ul className="chart-legend">
      {keys.map((key, index) => (
        <li className="chart-legend-item" key={key}>
          <span
            className="chart-legend-swatch"
            style={{ background: SERIES[index % SERIES.length] }}
            aria-hidden="true"
          />
          <span>{prettySeries(key)}</span>
        </li>
      ))}
    </ul>
  );
}

export function ChartView({
  result,
  chartType,
  xKey,
  valueKeys,
  lang,
}: {
  result: QueryResult;
  chartType: "line" | "area" | "bar";
  xKey: string | null;
  valueKeys: string[];
  lang: Lang;
}) {
  const compact = useMaxWidth(640);
  const { rows } = result;

  if (!xKey || valueKeys.length === 0 || rows.length === 0) {
    return <div className="chart-empty">{lang === "pt" ? "Sem colunas suficientes para o gráfico." : "Not enough columns for a chart."}</div>;
  }

  const money = valueKeys.some(isMoneyKey);
  const data = rows.map((row) => {
    const point: Record<string, unknown> = { __x: row[xKey] ?? "—" };
    for (const key of valueKeys) {
      const value = row[key];
      point[key] = typeof value === "number" ? value : 0;
    }
    return point;
  });

  const isPeriod = /periodo|mes|mês/i.test(xKey);
  const tickLabel = (value: unknown) => {
    const text = isPeriod ? periodLabel(value, lang) : String(value ?? "");
    return text.length > 26 ? `${text.slice(0, 25)}…` : text;
  };

  const grid = <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 4" vertical={false} />;
  const xAxis = (
    <XAxis
      dataKey="__x"
      tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
      tickLine={false}
      axisLine={{ stroke: "var(--chart-grid)" }}
      tickFormatter={tickLabel}
      interval="preserveStartEnd"
      minTickGap={14}
    />
  );

  if (chartType === "bar") {
    const single = valueKeys[0];
    return (
      <div className="chart-wrap">
        <ResponsiveContainer width="100%" height={Math.max(240, Math.min(420, rows.length * 34 + 60))}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 26, bottom: 4, left: 4 }} barCategoryGap="22%">
            {grid}
            <XAxis
              type="number"
              tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => axisMoney(value, lang)}
            />
            <YAxis
              type="category"
              dataKey="__x"
              width={compact ? 120 : 176}
              tick={<WrappedTick max={compact ? 17 : 26} />}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: "var(--md-surface-container)", opacity: 0.6 }}
              content={<TooltipBox lang={lang} money={money} xKey={xKey} />}
            />
            <Bar dataKey={single} name={prettySeries(single)} radius={[0, 7, 7, 0]} maxBarSize={26}>
              {data.map((_, index) => (
                <Cell key={index} fill={index === 0 ? "var(--series-1)" : "var(--series-4)"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const common = {
    data,
    margin: { top: 8, right: 18, bottom: 4, left: 4 },
  };

  if (chartType === "area") {
    return (
      <div className="chart-wrap">
        <SeriesLegend keys={valueKeys} />
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart {...common}>
            {grid}
            {xAxis}
            <YAxis
              tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
              tickLine={false}
              axisLine={false}
              width={62}
              tickFormatter={(value: number) => axisMoney(value, lang)}
            />
            <Tooltip content={<TooltipBox lang={lang} money={money} xKey={xKey} />} />
            {valueKeys.map((key, index) => (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                name={prettySeries(key)}
                stroke={SERIES[index % SERIES.length]}
                fill={SERIES[index % SERIES.length]}
                fillOpacity={0.16}
                strokeWidth={2.2}
                dot={false}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  return (
    <div className="chart-wrap">
      <SeriesLegend keys={valueKeys} />
      <ResponsiveContainer width="100%" height={300}>
        <LineChart {...common}>
          {grid}
          {xAxis}
          <YAxis
            tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
            tickLine={false}
            axisLine={false}
            width={62}
            tickFormatter={(value: number) => axisMoney(value, lang)}
          />
          <Tooltip content={<TooltipBox lang={lang} money={money} xKey={xKey} />} />
          {valueKeys.map((key, index) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={prettySeries(key)}
              stroke={SERIES[index % SERIES.length]}
              strokeWidth={2.4}
              dot={{ r: 2.4, strokeWidth: 0, fill: SERIES[index % SERIES.length] }}
              activeDot={{ r: 4.5 }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
