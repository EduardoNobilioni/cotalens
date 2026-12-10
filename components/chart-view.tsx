"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Lang, QueryResult } from "@/lib/types";
import { columnLabel, currency, displayName, isMoneyKey, isPercentKey, number, periodLabel, percent } from "@/lib/format";
import { CATEGORY_TICK_INTERVAL, barChartHeight, seriesTickPlan } from "@/lib/present";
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
            <span style={{ color: item.color }}>{String(item.name ?? columnLabel(key, lang))}</span>
            <span>{text}</span>
          </div>
        );
      })}
    </div>
  );
}

function seriesName(key: string, lang: Lang): string {
  return columnLabel(key, lang);
}

function axisText(value: unknown, xKey: string, lang: Lang): string {
  const text = String(value ?? "");
  if (/periodo|mes|mês/i.test(xKey)) return periodLabel(text, lang);
  if (/^(uf|partido)$/i.test(xKey) || /^[A-Z0-9]{1,6}$/.test(text)) return text;
  return displayName(text, lang);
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

function SeriesLegend({ keys, lang }: { keys: string[]; lang: Lang }) {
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
          <span>{seriesName(key, lang)}</span>
        </li>
      ))}
    </ul>
  );
}

function BarEndLabel({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  value = 0,
  lang,
  total,
}: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number;
  lang: Lang;
  total: number;
}) {
  const amount = Number(value) || 0;
  const share = total !== 0 ? amount / total : 0;
  const text = total !== 0 ? `${currency(amount, lang, true)} · ${percent(share, lang)}` : currency(amount, lang, true);
  return (
    <text
      x={x + width + 6}
      y={y + height / 2}
      fill="var(--md-on-surface-variant)"
      fontSize={10}
      dominantBaseline="central"
    >
      {text}
    </text>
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
    const raw = row[xKey] ?? "—";
    const point: Record<string, unknown> = {
      __x: chartType === "bar" ? axisText(raw, xKey, lang) : raw,
    };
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
  const ticks = seriesTickPlan(data.length);

  const grid = <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 4" vertical={false} />;
  const xAxis = (
    <XAxis
      dataKey="__x"
      tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
      tickLine={false}
      axisLine={{ stroke: "var(--chart-grid)" }}
      tickFormatter={tickLabel}
      interval={ticks.interval}
      minTickGap={0}
      angle={ticks.angle}
      textAnchor={ticks.angle === 0 ? "middle" : "end"}
      height={ticks.axisHeight}
      tickMargin={6}
    />
  );

  if (chartType === "bar") {
    const single = valueKeys[0];
    const total = data.reduce((sum, row) => sum + Number(row[single] ?? 0), 0);
    const labels = data.map((row) => String(row.__x ?? ""));
    const height = barChartHeight(labels, compact);
    const axisWidth = compact ? 120 : 176;
    return (
      <div className={labels.length > 40 ? "chart-scroll" : "chart-wrap"}>
        <ResponsiveContainer width="100%" height={height}>
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: compact ? 118 : 136, bottom: 4, left: 4 }}
            barCategoryGap="22%"
          >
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
              width={axisWidth}
              interval={CATEGORY_TICK_INTERVAL}
              tick={<WrappedTick max={compact ? 17 : 26} />}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              // 12 keeps the phone bubble clear of the siglas without a sideways scrollbar.
              // 40 keeps the desktop bubble in the plot, past the label column.
              position={{ x: axisWidth + (compact ? 12 : 40) }}
              isAnimationActive={false}
              allowEscapeViewBox={{ x: true, y: true }}
              wrapperStyle={{ zIndex: 5, pointerEvents: "none" }}
              cursor={{ fill: "var(--md-surface-container)", opacity: 0.6 }}
              content={<TooltipBox lang={lang} money={money} xKey={xKey} />}
            />
            <Bar
              dataKey={single}
              name={seriesName(single, lang)}
              radius={[0, 7, 7, 0]}
              maxBarSize={26}
              isAnimationActive={false}
            >
              {data.map((_, index) => (
                <Cell key={index} fill={index === 0 ? "var(--series-1)" : "var(--series-4)"} />
              ))}
              <LabelList
                dataKey={single}
                content={(props) => (
                  <BarEndLabel
                    x={Number(props.x ?? 0)}
                    y={Number(props.y ?? 0)}
                    width={Number(props.width ?? 0)}
                    height={Number(props.height ?? 0)}
                    value={Number(props.value ?? 0)}
                    lang={lang}
                    total={total}
                  />
                )}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const common = {
    data,
    margin: { top: 8, right: 18, bottom: ticks.angle === 0 ? 4 : 8, left: 8 },
  };

  if (chartType === "area") {
    return (
      <div className="chart-wrap">
        <SeriesLegend keys={valueKeys} lang={lang} />
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart {...common}>
            {grid}
            {xAxis}
            <YAxis
              tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
              tickLine={false}
              axisLine={false}
              width={76}
              tickFormatter={(value: number) => axisMoney(value, lang)}
            />
            <Tooltip
              allowEscapeViewBox={{ x: true, y: true }}
              wrapperStyle={{ zIndex: 5, pointerEvents: "none" }}
              content={<TooltipBox lang={lang} money={money} xKey={xKey} />}
            />
            {valueKeys.map((key, index) => (
              <Area
                key={key}
                type="monotone"
                dataKey={key}
                name={seriesName(key, lang)}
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
      <SeriesLegend keys={valueKeys} lang={lang} />
      <ResponsiveContainer width="100%" height={300}>
        <LineChart {...common}>
          {grid}
          {xAxis}
          <YAxis
            tick={{ fill: "var(--chart-axis)", fontSize: 10.5 }}
            tickLine={false}
            axisLine={false}
            width={76}
            tickFormatter={(value: number) => axisMoney(value, lang)}
          />
          <Tooltip
            allowEscapeViewBox={{ x: true, y: true }}
            wrapperStyle={{ zIndex: 5, pointerEvents: "none" }}
            content={<TooltipBox lang={lang} money={money} xKey={xKey} />}
          />
          {valueKeys.map((key, index) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={seriesName(key, lang)}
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
