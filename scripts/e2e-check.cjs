const { chromium } = require("playwright");
const fs = require("fs");

const OUT = "C:/Users/eduar/OpenBot/Shared/cotalens/evidence";
fs.mkdirSync(OUT, { recursive: true });

const errors = [];

async function settle(page, ms = 400) {
  await page.waitForTimeout(ms);
}

async function kpiValues(page) {
  return page.$$eval(".kpi-value", (nodes) => nodes.map((n) => n.textContent.trim()));
}

async function lastCard(page) {
  const cards = await page.$$(".viz-card");
  const card = cards[cards.length - 1];
  const title = await card.$eval(".viz-title", (n) => n.textContent.replace(/\s+/g, " ").trim());
  const kpis = await card.$$eval(".kpi-value", (nodes) => nodes.map((n) => n.textContent.trim()));
  const rows = await card.$$eval(".data-table tbody tr", (nodes) => nodes.length);
  const chart = await card.$$eval("svg.recharts-surface", (nodes) => nodes.length);
  return { title, kpis, tableRows: rows, chartSvgs: chart };
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });
  const page = await context.newPage();

  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

  await page.goto("http://localhost:3100", { waitUntil: "networkidle" });
  await page.waitForFunction(
    () => document.querySelector(".app-shell")?.getAttribute("data-ready") === "true",
    { timeout: 90000 },
  );
  await settle(page, 800);
  await page.screenshot({ path: `${OUT}/01-desktop-1440-claro.png` });

  const overview = await kpiValues(page);
  console.log("OVERVIEW", JSON.stringify(overview));

  const results = [];
  for (let i = 0; i < 6; i++) {
    const summary = await page.$(".suggestions-more");
    if (summary) {
      const open = await summary.evaluate((el) => Boolean(el.parentElement && el.parentElement.open));
      if (!open) await summary.click();
      await settle(page, 200);
    }
    const buttons = await page.$$(".suggestion");
    if (!buttons.length) {
      console.log("NO_SUGGESTIONS_LEFT", i);
      break;
    }
    const question = (await buttons[0].innerText()).replace(/\s+/g, " ").trim();
    await buttons[0].click();
    await page.waitForFunction((count) => document.querySelectorAll(".viz-card").length >= count, i + 2, {
      timeout: 30000,
    });
    await settle(page, 700);
    const card = await lastCard(page);
    results.push({ i, question, ...card });
    console.log("CARD", i + 1, JSON.stringify({ title: card.title, kpis: card.kpis, rows: card.tableRows }));
  }

  await page.screenshot({ path: `${OUT}/02-desktop-1440-resultados.png` });

  const sqlTabs = await page.$$(".tab-sql");
  if (sqlTabs.length) {
    await sqlTabs[sqlTabs.length - 1].click();
    await settle(page, 400);
    const sql = await page.$eval(".inspect-sql", (n) => n.textContent);
    console.log("INSPECT_SQL", sql.replace(/\s+/g, " ").slice(0, 120));
    await page.screenshot({ path: `${OUT}/03-desktop-1440-inspecionar.png` });
  }

  // Pergunta livre sem chave de IA: precisa avisar e não quebrar o app.
  await page.fill("#question", "Quanto o PL gastou com combustível em 2025?");
  await page.click(".composer-send");
  await settle(page, 2500);
  const chatText = await page.$eval(".chat-scroll", (n) => n.innerText.replace(/\s+/g, " "));
  const noKeySeen = chatText.includes("OPENROUTER_API_KEY") || chatText.includes("Sem chave");
  console.log("FREE_Q_NO_KEY", noKeySeen);
  if (!noKeySeen) console.log("CHAT_TAIL", chatText.slice(-260));
  const stillAlive = await page.$$eval(".viz-card", (nodes) => nodes.length);
  console.log("CARDS_AFTER_FREE_Q", stillAlive);

  await page.click(".canvas-header .icon-btn");
  await settle(page, 500);
  console.log("THEME", await page.evaluate(() => document.documentElement.dataset.theme));
  await page.screenshot({ path: `${OUT}/04-desktop-1440-escuro.png` });

  const langBtn = await page.$$(".canvas-header .pill-btn");
  await langBtn[1].click();
  await settle(page, 700);
  console.log("LANG", await page.evaluate(() => document.documentElement.lang));
  const titles = await page.$$eval(".viz-title", (nodes) => nodes.map((n) => n.textContent.replace(/\s+/g, " ").trim()));
  console.log("TITLES_EN", JSON.stringify(titles));
  await page.screenshot({ path: `${OUT}/05-desktop-1440-en-escuro.png` });

  const mobile = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  const mp = await mobile.newPage();
  mp.on("pageerror", (err) => errors.push(`mobile pageerror: ${err.message}`));
  await mp.goto("http://localhost:3100", { waitUntil: "networkidle" });
  await mp.waitForFunction(
    () => document.querySelector(".app-shell")?.getAttribute("data-ready") === "true",
    { timeout: 90000 },
  );
  await settle(mp, 500);
  await mp.screenshot({ path: `${OUT}/06-mobile-360-chat.png` });

  const mSuggest = await mp.$$(".suggestion");
  await mSuggest[0].click();
  await mp.waitForFunction(() => document.querySelectorAll(".viz-card").length >= 2, { timeout: 30000 });
  await settle(mp, 900);
  await mp.screenshot({ path: `${OUT}/07-mobile-360-graficos.png` });

  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log("MOBILE_OVERFLOW", overflow);

  await mobile.close();
  await context.close();
  await browser.close();

  console.log("ERRORS", JSON.stringify(errors.slice(0, 8)));
  fs.writeFileSync(`${OUT}/run-log.json`, JSON.stringify({ overview, results, errors, overflow }, null, 2));
})().catch((error) => {
  console.error("FATAL", error.message);
  process.exit(1);
});
