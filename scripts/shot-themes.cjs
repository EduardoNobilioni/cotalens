const { chromium } = require("playwright");
const fs = require("fs");

const OUT = "C:/Users/eduar/OpenBot/Shared/cotalens/evidence";
fs.mkdirSync(OUT, { recursive: true });

const READY = () =>
  document.querySelector(".composer-hint .mono")?.textContent.includes("100%");

(async () => {
  const browser = await chromium.launch();
  const errors = [];

  // ---------- desktop escuro ----------
  const dark = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
  const dp = await dark.newPage();
  dp.on("pageerror", (e) => errors.push(`dark: ${e.message}`));
  await dp.addInitScript(() => localStorage.setItem("cotalens-theme", "dark"));
  await dp.goto("http://localhost:3100", { waitUntil: "networkidle" });
  await dp.waitForFunction(READY, { timeout: 90000 });
  await dp.waitForTimeout(700);
  await dp.screenshot({ path: `${OUT}/10-escuro-inicial.png` });

  const s = await dp.$$(".suggestion");
  await s[0].click();
  await dp.waitForFunction(() => document.querySelectorAll(".viz-card").length >= 2, { timeout: 30000 });
  await dp.waitForTimeout(900);
  await dp.screenshot({ path: `${OUT}/11-escuro-card.png` });

  // drawer com ícone corrigido
  const cards = await dp.$$(".viz-card");
  await cards[1].scrollIntoViewIfNeeded();
  await (await cards[1].$$(".inspect-toggle"))[0].click();
  await dp.waitForTimeout(500);
  await (await dp.$(".inspect-drawer")).scrollIntoViewIfNeeded();
  await dp.waitForTimeout(300);
  await dp.screenshot({ path: `${OUT}/12-escuro-drawer.png` });
  await dark.close();

  // ---------- mobile ----------
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: "light" });
  const mp = await mobile.newPage();
  mp.on("pageerror", (e) => errors.push(`mobile: ${e.message}`));
  await mp.goto("http://localhost:3100", { waitUntil: "networkidle" });
  await mp.waitForFunction(READY, { timeout: 90000 });
  await mp.waitForTimeout(600);
  await mp.screenshot({ path: `${OUT}/13-mobile-chat.png` });

  const ms = await mp.$$(".suggestion");
  await ms[0].click();
  await mp.waitForFunction(() => document.querySelectorAll(".viz-card").length >= 2, { timeout: 30000 });
  await mp.waitForTimeout(1000);
  await mp.screenshot({ path: `${OUT}/14-mobile-graficos.png` });
  await mp.evaluate(() => document.querySelector(".canvas-scroll")?.scrollTo(0, 99999));
  await mp.waitForTimeout(400);
  await mp.screenshot({ path: `${OUT}/15-mobile-graficos-fim.png` });

  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const tableOverflow = await mp.evaluate(() =>
    Array.from(document.querySelectorAll(".table-scroll"))
      .map((n) => n.scrollWidth - n.clientWidth)
      .filter((n) => n > 1),
  );
  console.log("MOBILE_OVERFLOW", overflow);
  console.log("MOBILE_TABLE_OVERFLOW", JSON.stringify(tableOverflow));
  await mobile.close();
  await browser.close();
  console.log("ERRORS", JSON.stringify(errors.slice(0, 5)));
})().catch((e) => {
  console.error("FATAL", e.message);
  process.exit(1);
});
