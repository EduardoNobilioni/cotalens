"use client";

import { useMemo, useState } from "react";
import type { Lang, Row } from "@/lib/types";
import { cell, columnLabel, isCountKey, isMoneyKey } from "@/lib/format";
import { dict } from "@/lib/i18n";

const PAGE = 10;

function isNumericColumn(rows: Row[], key: string): boolean {
  let seen = 0;
  for (const row of rows) {
    const value = row[key];
    if (value === null || value === undefined) continue;
    if (typeof value !== "number") return false;
    seen += 1;
  }
  return seen > 0;
}

export function DataTable({
  columns,
  rows,
  lang,
  searchable = true,
  pageSize = PAGE,
  moneyKeys,
}: {
  columns: string[];
  rows: Row[];
  lang: Lang;
  searchable?: boolean;
  pageSize?: number;
  moneyKeys?: string[];
}) {
  const t = dict[lang];
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const money = useMemo(() => {
    const named = columns.filter((column) => !isCountKey(column) && isMoneyKey(column));
    if (!moneyKeys?.length) return named;
    return Array.from(new Set([...named, ...moneyKeys]));
  }, [columns, moneyKeys]);

  const numeric = useMemo(
    () => new Set(columns.filter((column) => isNumericColumn(rows, column))),
    [columns, rows],
  );

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    let next = rows;
    if (term) {
      next = rows.filter((row) =>
        columns.some((column) => String(cell(row[column], column, lang, money)).toLowerCase().includes(term)),
      );
    }
    if (sort) {
      const sign = sort.dir === "asc" ? 1 : -1;
      next = [...next].sort((a, b) => {
        const left = a[sort.key];
        const right = b[sort.key];
        if (typeof left === "number" && typeof right === "number") return (left - right) * sign;
        return String(left ?? "").localeCompare(String(right ?? ""), lang === "pt" ? "pt-BR" : "en") * sign;
      });
    }
    return next;
  }, [rows, columns, query, sort, lang, money]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, totalPages - 1);
  const slice = filtered.slice(current * pageSize, current * pageSize + pageSize);

  const toggleSort = (key: string) => {
    setPage(0);
    setSort((prev) => {
      if (!prev || prev.key !== key) return { key, dir: numeric.has(key) ? "desc" : "asc" };
      return { key, dir: prev.dir === "asc" ? "desc" : "asc" };
    });
  };

  if (columns.length === 0) return null;

  return (
    <div className="table-block">
      {searchable && (
        <div className="table-bar">
          <h4 className="table-title">{t.resultTable}</h4>
          <input
            className="table-search"
            type="search"
            value={query}
            placeholder={t.search}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            aria-label={t.search}
          />
        </div>
      )}

      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} className={numeric.has(column) ? "num" : undefined}>
                  <button
                    type="button"
                    className="sort-btn"
                    onClick={() => toggleSort(column)}
                    aria-label={`${column} — ${sort?.key === column ? sort.dir : "sort"}`}
                  >
                    {columnLabel(column, lang)}
                    {sort?.key === column && <span aria-hidden="true">{sort.dir === "asc" ? "▲" : "▼"}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {slice.map((row, index) => (
              <tr key={index}>
                {columns.map((column) => (
                  <td key={column} className={numeric.has(column) ? "num" : undefined} title={String(row[column] ?? "")}>
                    {cell(row[column], column, lang, money)}
                  </td>
                ))}
              </tr>
            ))}
            {slice.length === 0 && (
              <tr>
                <td colSpan={columns.length} className="muted">
                  {lang === "pt" ? "Nenhuma linha encontrada." : "No matching rows."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="table-pager">
          <span>
            {t.page} {current + 1} {t.of} {totalPages}
          </span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-ghost" disabled={current === 0} onClick={() => setPage(current - 1)}>
              {t.prev}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={current >= totalPages - 1}
              onClick={() => setPage(current + 1)}
            >
              {t.next}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
