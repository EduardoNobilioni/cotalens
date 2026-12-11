"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis, AnalysisPlan, ChatMessage, Lang, QueryResult } from "@/lib/types";
import { dict, fill } from "@/lib/i18n";
import { GOLD, findGold, normalizeQuestion } from "@/lib/gold";
import { guardSql } from "@/lib/sql-guard";
import { datasetOverview, getConnection, runQuery } from "@/lib/duckdb";
import { currency, number } from "@/lib/format";
import { duckDbErrorText } from "@/lib/duckdb-error.mjs";
import { derive } from "@/lib/analysis";
import { Brand } from "./brand";
import { LangPills, SendIcon, ThemeToggle, InfoIcon } from "./controls";
import { AnalysisCard } from "./analysis-card";
import { ChartView } from "./chart-view";
import { useMaxWidth } from "./use-narrow";

type Phase = "idle" | "engine" | "downloading" | "indexing" | "ready" | "error";

const PANORAMA_SQL = `SELECT ano || '-' || printf('%02d', mes) AS periodo,
       ROUND(SUM(vlrLiquido), 2) AS total
FROM ceap
GROUP BY periodo
ORDER BY periodo`;

function readTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem("cotalens-theme");
  if (stored === "dark" || stored === "light") return stored;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function readLang(): Lang {
  if (typeof window === "undefined") return "pt";
  const stored = window.localStorage.getItem("cotalens-lang");
  return stored === "en" ? "en" : "pt";
}

export function App() {
  const [lang, setLang] = useState<Lang>("pt");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [hydrated, setHydrated] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [cards, setCards] = useState<Analysis[]>([]);
  const [usedGold, setUsedGold] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [mobileTab, setMobileTab] = useState<"chat" | "charts">("chat");

  const narrow = useMaxWidth(640);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [bootError, setBootError] = useState<string | null>(null);
  const [overview, setOverview] = useState<Awaited<ReturnType<typeof datasetOverview>> | null>(null);
  const [panorama, setPanorama] = useState<QueryResult | null>(null);

  const chatEnd = useRef<HTMLDivElement | null>(null);
  const canvasScroll = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const foldRef = useRef<HTMLDetailsElement | null>(null);

  const t = dict[lang];

  useEffect(() => {
    setTheme(readTheme());
    setLang(readLang());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem("cotalens-theme", theme);
  }, [theme, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.lang = lang === "pt" ? "pt-BR" : "en";
    window.localStorage.setItem("cotalens-lang", lang);
  }, [lang, hydrated]);

  // Boot do DuckDB + visão geral
  useEffect(() => {
    let alive = true;
    getConnection((message, value) => {
      if (!alive) return;
      setPhase(message as Phase);
      if (typeof value === "number") setProgress(value);
    })
      .then(() => {
        if (!alive) return;
        setPhase("ready");
        setProgress(100);
        return Promise.all([datasetOverview(), runQuery(PANORAMA_SQL)]);
      })
      .then((result) => {
        if (!alive || !result) return;
        const [overviewResult, panoramaResult] = result;
        if (overviewResult) setOverview(overviewResult);
        if (panoramaResult) setPanorama(panoramaResult);
      })
      .catch((error: unknown) => {
        if (!alive) return;
        setPhase("error");
        setBootError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (messages.length === 0 && !busy) return;
    chatEnd.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages, busy]);

  // Ao entrar um card novo, leva o título dele para o começo da área rolável.
  // O cabeçalho da prancha fica fora dessa área, então não precisa de folga.
  useEffect(() => {
    if (cards.length === 0) return;
    const nodes = canvasScroll.current?.querySelectorAll<HTMLElement>(".viz-card");
    const last = nodes?.[nodes.length - 1];
    last?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [cards.length]);

  // Cards do modo demo acompanham o idioma.
  useEffect(() => {
    setCards((prev) =>
      prev.map((card) => {
        const gold = findGold(card.question, lang);
        return gold ? { ...card, plan: gold.plan[lang] } : card;
      }),
    );
  }, [lang]);

  const goldSuggestions = useMemo(
    () =>
      GOLD.filter((entry) => !usedGold.includes(entry.id)).map((entry) => ({
        id: entry.id,
        text: entry.question[lang],
      })),
    [lang, usedGold],
  );

  const asked = messages.some((message) => message.role === "user");

  const askedQuestions = useMemo(
    () =>
      new Set(
        messages
          .filter((message) => message.role === "user")
          .map((message) => normalizeQuestion(message.text)),
      ),
    [messages],
  );

  // FollowUps da análise mais recente. Perguntas livres chegam com as duas
  // línguas (followUpsByLang), então a troca PT/EN no botão só relê a lista.
  // Cards do modo demo trocam de plano inteiro e caem no followUps do idioma.
  const latestFollowUps = useMemo(() => {
    for (let index = cards.length - 1; index >= 0; index -= 1) {
      const plan = cards[index].plan;
      const list = plan.followUpsByLang?.[lang] ?? plan.followUps ?? [];
      if (list.length) return list;
    }
    return [];
  }, [cards, lang]);

  // Antes da 1ª pergunta: as 6 perguntas de ouro, como sempre.
  // Depois: 3 a 4 followUps contextuais, sem repetir o que já foi perguntado.
  // Se vierem de menos (ou nada), completa com perguntas de ouro ainda não usadas.
  const suggestions = useMemo(() => {
    if (!asked) return goldSuggestions;
    const seen = new Set(askedQuestions);
    const picked: { id: string; text: string }[] = [];
    for (const text of latestFollowUps) {
      const key = normalizeQuestion(text);
      if (!key || seen.has(key) || picked.some((item) => normalizeQuestion(item.text) === key)) continue;
      picked.push({ id: `follow-${picked.length}`, text });
      seen.add(key);
      if (picked.length === 4) return picked;
    }
    if (picked.length >= 3) return picked;
    for (const item of goldSuggestions) {
      if (picked.length === 4) break;
      if (seen.has(normalizeQuestion(item.text))) continue;
      picked.push(item);
      seen.add(normalizeQuestion(item.text));
    }
    // Último recurso: repete o último bloco em vez de deixar a área vazia.
    if (picked.length === 0) {
      return latestFollowUps.slice(0, 4).map((text, index) => ({ id: `follow-${index}`, text }));
    }
    return picked;
  }, [asked, askedQuestions, goldSuggestions, latestFollowUps]);

  // Depois de cada resposta, "Outras perguntas" abre com as sugestões novas.
  // A pessoa pode fechar até a próxima pergunta ou troca de idioma.
  useEffect(() => {
    if (asked && foldRef.current) foldRef.current.open = true;
  }, [asked, cards.length, lang]);

  const pushMessage = useCallback((role: ChatMessage["role"], text: string, cardId?: string) => {
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), role, text, cardId }]);
  }, []);

  const focusCard = useCallback((id: string) => {
    setMobileTab("charts");
    window.setTimeout(() => {
      document.getElementById(`card-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 80);
  }, []);

  const execute = useCallback(
    async (question: string, plan: AnalysisPlan, demo: boolean): Promise<{ narrative: string; cardId: string } | null> => {
      const check = guardSql(plan.sql);
      if (!check.ok || !check.executable) {
        setCards((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            plan: { ...plan, demo },
            question,
            result: null,
            error: t.errorGuard,
            createdAt: Date.now(),
          },
        ]);
        return null;
      }

      const finish = (result: Awaited<ReturnType<typeof runQuery>>, resolved: AnalysisPlan) => {
        const cardId = crypto.randomUUID();
        const narrative = derive(result, resolved, lang).narrative;
        setCards((prev) => [
          ...prev,
          { id: cardId, plan: resolved, question, result, error: null, createdAt: Date.now() },
        ]);
        return { narrative, cardId };
      };

      try {
        const result = await runQuery(check.executable);
        return finish(result, { ...plan, demo });
      } catch (firstError) {
        const message = firstError instanceof Error ? firstError.message : String(firstError);
        const duckError = duckDbErrorText(message);

        // Um retry automático: só o erro real do DuckDB volta para o modelo corrigir.
        if (!demo && duckError) {
          try {
            const response = await fetch("/api/ask", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                question,
                lang,
                previousSql: plan.sql,
                previousError: duckError,
              }),
            });
            if (response.ok) {
              const data = (await response.json()) as { plan: AnalysisPlan };
              const retryCheck = guardSql(data.plan.sql);
              if (retryCheck.ok && retryCheck.executable) {
                const resolved: AnalysisPlan = { ...data.plan, demo: false };
                const result = await runQuery(retryCheck.executable);
                return finish(result, resolved);
              }
            }
          } catch {
            /* mantém o erro original */
          }
        }

        setCards((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            plan: { ...plan, demo },
            question,
            result: null,
            error: message === "query_timeout" ? t.errorSql : `${t.errorSql} (${message})`,
            createdAt: Date.now(),
          },
        ]);
        return null;
      }
    },
    [lang, t],
  );

  const ask = useCallback(
    async (raw: string) => {
      const question = raw.trim();
      if (!question || busy) return;
      if (phase !== "ready") {
        setNotice(t.loadingEngine);
        return;
      }

      setDraft("");
      setNotice(null);
      setBusy(true);
      pushMessage("user", question);

      try {
        const gold = findGold(question, lang);
        if (gold) {
          setUsedGold((prev) => (prev.includes(gold.id) ? prev : [...prev, gold.id]));
          const plan = gold.plan[lang];
          const resolved = await execute(question, plan, true);
          if (resolved) {
            setMobileTab("charts");
            pushMessage("agent", resolved.narrative, resolved.cardId);
          } else {
            pushMessage("agent", t.errorSql);
          }
          return;
        }

        const response = await fetch("/api/ask", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ question, lang }),
        });
        const data = (await response.json()) as {
          plan?: AnalysisPlan & { inScope?: boolean };
          code?: string;
          message?: string;
        };

        if (!response.ok) {
          const message =
            data.code === "no_key" ? t.noKey : data.code === "rate_limited" ? t.rateLimited : data.message || t.errorGeneric;
          if (data.code !== "no_key") setNotice(message);
          pushMessage("agent", message);
          return;
        }

        if (data.plan && data.plan.inScope === false) {
          pushMessage("agent", t.outOfScope);
          return;
        }

        if (!data.plan?.sql) {
          setNotice(t.errorGeneric);
          pushMessage("agent", t.errorGeneric);
          return;
        }

        const plan: AnalysisPlan = {
          title: data.plan.title,
          sql: data.plan.sql,
          chartType: data.plan.chartType,
          xKey: data.plan.xKey ?? null,
          yKey: data.plan.yKey ?? null,
          interpretation: data.plan.interpretation ?? null,
          followUps: data.plan.followUpsByLang?.[lang] ?? data.plan.followUps,
          followUpsByLang: data.plan.followUpsByLang,
          demo: false,
        };

        const resolved = await execute(question, plan, false);
        if (resolved) {
          setMobileTab("charts");
          pushMessage("agent", resolved.narrative, resolved.cardId);
        } else {
          pushMessage("agent", t.errorSql);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : t.errorGeneric;
        setNotice(message);
        pushMessage("agent", message);
      } finally {
        setBusy(false);
      }
    },
    [busy, execute, lang, phase, pushMessage, t],
  );

  const reset = () => {
    setCards([]);
    setMessages([]);
    setUsedGold([]);
    setNotice(null);
    setDraft("");
    setMobileTab("chat");
    inputRef.current?.focus();
  };

  const phaseText =
    phase === "engine"
      ? t.loadingEngine
      : phase === "downloading"
        ? `${t.loadingDownload} · ${progress}%`
        : phase === "indexing"
          ? t.loadingIndex
          : phase === "ready"
            ? t.datasetLoaded
            : phase === "error"
              ? bootError ?? t.errorGeneric
              : t.loadingEngine;

  const themeLabel = theme === "dark" ? t.themeToLight : t.themeToDark;
  const suggestionList = (
    <div className="suggestions">
      {suggestions.map((item, index) => (
        <button
          key={item.id}
          type="button"
          className="suggestion"
          onClick={() => ask(item.text)}
          disabled={busy || phase !== "ready"}
        >
          <span className="suggestion-num">{String(index + 1).padStart(2, "0")}</span>
          <span>{item.text}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="app-shell" data-mobile-tab={mobileTab} data-ready={phase === "ready" ? "true" : "false"}>
      <header className="mobile-topbar">
        <div className="mobile-top-row">
          <Brand lang={lang} compact />
          <div className="mobile-utilities">
            <LangPills lang={lang} onChange={setLang} />
            <ThemeToggle theme={theme} onToggle={() => setTheme(theme === "dark" ? "light" : "dark")} label={themeLabel} />
          </div>
        </div>
        <button type="button" className="btn btn-tonal mobile-new" onClick={reset}>
          {t.newAnalysis}
        </button>
        <div className="mobile-tabs" role="tablist" aria-label={t.boardTitle}>
          <button
            type="button"
            className="mobile-tab"
            role="tab"
            aria-selected={mobileTab === "chat"}
            onClick={() => setMobileTab("chat")}
          >
            {t.mobileChat}
          </button>
          <button
            type="button"
            className="mobile-tab"
            role="tab"
            aria-selected={mobileTab === "charts"}
            onClick={() => setMobileTab("charts")}
          >
            {t.mobileCharts}
            {cards.length > 0 ? ` (${cards.length})` : ""}
          </button>
        </div>
      </header>

      {/* ------------------------------- CHAT ------------------------------- */}
      <aside className="pane chat-pane" aria-label={t.mobileChat}>
        <header className="pane-header">
          <Brand lang={lang} />
          <button type="button" className="btn btn-tonal" onClick={reset}>
            {t.newAnalysis}
          </button>
        </header>

        <div className="chat-scroll">
          {messages.length === 0 && (
            <div className="intro">
              <h1 className="chat-empty-title">{t.chatTitle}</h1>
              <p className="intro-brief">{t.introBrief}</p>
              {phase === "error" && (
                <div className="notice notice-warn">
                  <InfoIcon />
                  <span>{bootError ?? t.errorGeneric}</span>
                </div>
              )}
            </div>
          )}

          {messages.map((message) => {
            const cardPos = message.cardId ? cards.findIndex((card) => card.id === message.cardId) + 1 : 0;
            return (
              <div key={message.id} className={`msg ${message.role === "user" ? "msg-user" : "msg-agent"}`}>
                <div className="msg-bubble">{message.text}</div>
                {message.cardId && cardPos > 0 && (
                  <button type="button" className="see-chart" onClick={() => focusCard(message.cardId!)}>
                    {fill(t.seeChart, { n: String(cardPos).padStart(2, "0") })}
                  </button>
                )}
                <span className="msg-meta">{message.role === "user" ? t.you : t.analyst}</span>
              </div>
            );
          })}

          {busy && (
            <div className="msg msg-agent">
              <div className="msg-bubble">
                <span className="typing" aria-label={t.loadingQuery}>
                  <span />
                  <span />
                  <span />
                </span>
              </div>
              <span className="msg-meta">{t.loadingPlan}</span>
            </div>
          )}

          {notice && messages.length > 0 && (
            <div className="notice notice-warn">
              <InfoIcon />
              <span>{notice}</span>
            </div>
          )}

          {suggestions.length > 0 &&
            (asked ? (
              <details className="suggestions-fold" ref={foldRef}>
                <summary className="suggestions-more">
                  {t.moreSuggestions} ({suggestions.length})
                </summary>
                {suggestionList}
              </details>
            ) : (
              <div>
                <div className="suggestions-label">{t.suggestionsLabel}</div>
                {suggestionList}
              </div>
            ))}

          <div ref={chatEnd} />
        </div>

        <div className="composer">
          <form
            className="composer-form"
            onSubmit={(event) => {
              event.preventDefault();
              ask(draft);
            }}
          >
            <label htmlFor="question" className="sr-only">
              {t.placeholder}
            </label>
            <input
              id="question"
              ref={inputRef}
              className="composer-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={phase === "ready" ? (narrow ? t.placeholderShort : t.placeholder) : phaseText}
              disabled={phase !== "ready"}
              autoComplete="off"
            />
            <button type="submit" className="composer-send" disabled={busy || !draft.trim() || phase !== "ready"} aria-label={t.send}>
              <SendIcon />
            </button>
          </form>
        </div>
      </aside>

      {/* ------------------------------ CANVAS ------------------------------ */}
      <main className="pane canvas-pane" aria-label={t.boardTitle}>
        <header className="canvas-header">
          <div className="canvas-titles">
            <h2 className="canvas-title">{t.boardTitle}</h2>
            <span className="canvas-source">{t.source}</span>
          </div>
          <div className="canvas-actions">
            <div className="desktop-only">
              <LangPills lang={lang} onChange={setLang} />
            </div>
            <div className="desktop-only">
              <ThemeToggle theme={theme} onToggle={() => setTheme(theme === "dark" ? "light" : "dark")} label={themeLabel} />
            </div>
          </div>
        </header>

        <div className="canvas-scroll" ref={canvasScroll}>
          {/* Visão geral da base */}
          <section className="viz-card" aria-labelledby="overview-title">
            <div className="viz-head">
              <div className="viz-title-wrap">
                <h2 className="viz-title" id="overview-title">
                  {t.overviewTitle}
                </h2>
                <p className="viz-subtitle">{t.overviewSub}</p>
              </div>
              <span className="chart-type-tag">
                {overview ? `${number(overview.rows[0]?.deputados as number, lang)} ${t.lawmakerCount}` : "—"}
              </span>
            </div>

            <div className="kpi-grid">
              <div className="kpi">
                <div className="kpi-label">{t.totalLabel}</div>
                <div className="kpi-value">
                  {overview ? currency(Number(overview.rows[0]?.total_liquido ?? 0), lang, true) : "—"}
                </div>
              </div>
              <div className="kpi">
                <div className="kpi-label">{t.rowCount}</div>
                <div className="kpi-value">
                  {overview ? number(Number(overview.rows[0]?.lancamentos ?? 0), lang) : "—"}
                </div>
                <div className="kpi-sub">{t.datasetLoaded}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">{t.lawmakerCount}</div>
                <div className="kpi-value">
                  {overview ? number(Number(overview.rows[0]?.deputados ?? 0), lang) : "—"}
                </div>
                <div className="kpi-sub">{t.leadershipShort}</div>
              </div>
              <div className="kpi">
                <div className="kpi-label">{t.yearsLabel}</div>
                <div className="kpi-value">
                  {overview ? `${overview.rows[0]?.ano_inicial}–${overview.rows[0]?.ano_final}` : "—"}
                </div>
              </div>
            </div>

            {panorama && panorama.rows.length > 0 && (
              <>
                <h3 className="panorama-title">{t.panoramaTitle}</h3>
                <ChartView result={panorama} chartType="area" xKey="periodo" valueKeys={["total"]} lang={lang} />
              </>
            )}

            <div className="notice notice-warn">
              <InfoIcon />
              <span>{t.provisional}</span>
            </div>
          </section>

          {cards.map((card, index) => (
            <AnalysisCard
              key={card.id}
              analysis={card}
              index={index + 1}
              total={cards.length}
              lang={lang}
              onRetry={() => ask(card.question)}
              onJump={(target) => {
                const next = cards[target - 1];
                if (next) focusCard(next.id);
              }}
            />
          ))}

          {busy && (
            <div className="loading-card">
              <div className="loading-bar">
                <span className="spinner" aria-hidden="true" />
                {t.loadingQuery}
              </div>
              <div className="stack">
                <div className="skeleton" style={{ width: "68%" }} />
                <div className="skeleton" style={{ width: "48%" }} />
              </div>
            </div>
          )}

        </div>
      </main>    </div>
  );
}
