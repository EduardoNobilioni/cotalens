/**
 * E2E do caminho completo com LLM simulado: pergunta livre -> /api/ask -> SQL
 * validado -> DuckDB no navegador -> card. Cobre também o retry automático
 * quando o DuckDB recusa a primeira consulta.
 *
 * Sobe o mock (scripts/mock-llm.cjs) e o Next já compilado, roda o Playwright e
 * derruba tudo no fim.
 */
const { spawn, spawnSync } = require("child_process");
const path = require("path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const OUT = path.join(root, "evidence");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(url, tries = 80) {
  for (let i = 0; i < tries; i++) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return true;
    } catch {
      /* ainda subindo */
    }
    await sleep(400);
  }
  return false;
}

(async () => {
  const guard = spawnSync(process.execPath, ["scripts/sql-guard-check.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  process.stdout.write(guard.stdout || "");
  process.stderr.write(guard.stderr || "");
  if (guard.status !== 0) {
    console.log("GUARD_CHECK_FAILED");
    process.exit(guard.status || 1);
  }

  const safety = spawnSync(process.execPath, ["scripts/export-prompt-check.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  process.stdout.write(safety.stdout || "");
  process.stderr.write(safety.stderr || "");
  if (safety.status !== 0) {
    console.log("EXPORT_PROMPT_CHECK_FAILED");
    process.exit(safety.status || 1);
  }

  const mock = spawn(process.execPath, ["scripts/mock-llm.cjs"], { cwd: root, stdio: "ignore" });
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3100"], {
    cwd: root,
    env: {
      ...process.env,
      OPENROUTER_API_KEY: "test-key",
      OPENROUTER_BASE_URL: "http://localhost:4010/api/v1",
      OPENROUTER_MODEL: "mock/model",
    },
    stdio: "ignore",
  });

  try {
    if (!(await waitFor("http://localhost:3100"))) throw new Error("next não subiu");

    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto("http://localhost:3100", { waitUntil: "networkidle" });
    await page.waitForFunction(
      () => document.querySelector(".app-shell")?.getAttribute("data-ready") === "true",
      { timeout: 90000 },
    );

    const cardCount = () => page.$$eval(".viz-card", (nodes) => nodes.length);
    const lastCard = async () => {
      const cards = await page.$$(".viz-card");
      const card = cards[cards.length - 1];
      return {
        title: (await card.$eval(".viz-title", (n) => n.textContent)).replace(/\s+/g, " ").trim(),
        kpis: await card.$$eval(".kpi-value", (n) => n.map((x) => x.textContent.trim())),
        rows: await card.$$eval(".data-table tbody tr", (n) => n.length),
        chart: await card.$$eval("svg.recharts-surface", (n) => n.length),
      };
    };

    const ask = async (question, expectCards, waitMs = 4000) => {
      await page.fill("#question", question);
      await page.click(".composer-send");
      await sleep(waitMs);
      const count = await cardCount();
      const result = count === expectCards ? await lastCard() : null;
      console.log(
        `${count === expectCards ? "PASS" : "FAIL"} "${question}" cards=${count} expect=${expectCards}` +
          (result ? ` title=${JSON.stringify(result.title)} kpis=${JSON.stringify(result.kpis)} rows=${result.rows} chart=${result.chart}` : ""),
      );
      return count === expectCards && result;
    };

    let failures = 0;
    const before = await cardCount();
    if (before !== 1) failures += 1;
    console.log(`${before === 1 ? "PASS" : "FAIL"} carga inicial cards=${before}`);

    // 1) pergunta livre respondida pelo "modelo" estruturado
    const ok = await ask("MOCK_OK quais as 5 maiores categorias de 2025?", 2, 5000);
    if (!ok || ok.rows !== 5 || ok.chart !== 1) failures += 1;
    const dyn = await page.$$eval(".suggestions-fold .suggestion", (nodes) =>
      nodes.map((n) => (n.querySelector("span:last-child")?.textContent ?? "").replace(/\s+/g, " ").trim()),
    );
    const foldOpen = await page.$eval(".suggestions-fold", (el) => el.open).catch(() => false);
    const dynOk = foldOpen && dyn.length >= 3 && dyn.length <= 4;
    if (!dynOk) failures += 1;
    console.log(`${dynOk ? "PASS" : "FAIL"} followUps no bloco aberto open=${foldOpen} n=${dyn.length} ${JSON.stringify(dyn)}`);
    await page.screenshot({ path: `${OUT}/20-llm-primeiro-card.png` });

    // 1b) pergunta livre: PT -> EN -> PT troca as linhas sem nova chamada.
    const readSuggestions = () =>
      page.$$eval(".suggestions-fold .suggestion", (nodes) =>
        nodes.map((n) => (n.querySelector("span:last-child")?.textContent ?? "").replace(/\s+/g, " ").trim()),
      );
    const langPills = await page.$$(".canvas-header .pill-group .pill-btn");
    await langPills[1].click();
    await sleep(500);
    const enDyn = await readSuggestions();
    const enFoldOpen = await page.$eval(".suggestions-fold", (el) => el.open).catch(() => false);
    const switched = enFoldOpen && enDyn.length >= 3 && enDyn.join("|") !== dyn.join("|");
    if (!switched) failures += 1;
    console.log(`${switched ? "PASS" : "FAIL"} followUps trocam para EN open=${enFoldOpen} ${JSON.stringify(enDyn)}`);

    await langPills[0].click();
    await sleep(500);
    const backPt = await readSuggestions();
    const restored = backPt.join("|") === dyn.join("|");
    if (!restored) failures += 1;
    console.log(`${restored ? "PASS" : "FAIL"} followUps voltam para PT ${JSON.stringify(backPt)}`);
    await page.screenshot({ path: `${OUT}/20b-llm-followups-idioma.png` });

    // 2) primeira consulta quebra no DuckDB -> retry automático com o erro
    const retried = await ask("MOCK_BROKEN categorias por ano", 3, 9000);
    if (!retried || retried.rows === 0) failures += 1;
    const chatAfterRetry = await page.$eval(".chat-scroll", (n) => n.innerText);
    if (/Tentativa com coluna inválida/.test(chatAfterRetry)) {
      failures += 1;
      console.log('FAIL chat anunciou o plano que falhou em vez do plano corrigido');
    } else {
      console.log("PASS chat anuncia o título do plano que de fato rodou");
    }
    await page.screenshot({ path: `${OUT}/21-llm-retry.png` });

    // 3) fora do escopo: aviso no chat, nenhum card novo
    await ask("MOCK_OUTSCOPE quem são os senadores?", 3, 4000);
    const outOfScope = await page.$eval(".chat-scroll", (n) => n.innerText);
    if (!/fora do escopo|outside CEAP/i.test(outOfScope)) failures += 1;

    // 4) SQL destrutivo: guarda recusa no servidor, nenhum card novo
    await ask("MOCK_UNSAFE apague tudo", 3, 4000);
    const unsafeText = await page.$eval(".chat-scroll", (n) => n.innerText);
    if (!/recusada|rejected|unsafe|segurança/i.test(unsafeText)) failures += 1;

    await ask("MOCK_READ leia um parquet remoto", 3, 4000);
    const readText = await page.$eval(".chat-scroll", (n) => n.innerText);
    const readOk = /recusada|rejected|unsafe|segurança/i.test(readText);
    if (!readOk) failures += 1;
    console.log(`${readOk ? "PASS" : "FAIL"} guarda recusou read_parquet no chat`);

    console.log("CHAT_ERRORS", JSON.stringify(errors.slice(0, 5)));
    if (errors.length) failures += 1;
    console.log(failures === 0 ? "ALL_PASS" : `FAILURES ${failures}`);

    await browser.close();
    process.exitCode = failures === 0 ? 0 : 1;
  } catch (error) {
    console.error("FATAL", error.message);
    process.exitCode = 1;
  } finally {
    server.kill();
    mock.kill();
    await sleep(400);
  }
})();
