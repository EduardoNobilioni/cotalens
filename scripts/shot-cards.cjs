const { chromium } = require("playwright");
const fs = require("fs");

const OUT = "C:/Users/eduar/OpenBot/Shared/cotalens/evidence";
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("http://localhost:3100", { waitUntil: "networkidle" });
  await page.waitForFunction(
    () => document.querySelector(".composer-hint .mono")?.textContent.includes("100%"),
    { timeout: 90000 },
  );
  await page.waitForTimeout(600);

  const labels = ["categorias", "divulgacao", "ufs", "partidos", "fornecedores", "estornos"];
  for (let i = 0; i < 6; i++) {
    const buttons = await page.$$(".suggestion");
    if (!buttons.length) break;
    await buttons[0].click();
    await page.waitForFunction((c) => document.querySelectorAll(".viz-card").length >= c, i + 2, { timeout: 30000 });
    await page.waitForTimeout(650);
    const cards = await page.$$(".viz-card");
    await cards[cards.length - 1].scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    await cards[cards.length - 1].screenshot({ path: `${OUT}/card-${i + 1}-${labels[i]}.png` });
  }

  // card 1 em detalhe, com drawer aberto
  const cards = await page.$$(".viz-card");
  await cards[1].scrollIntoViewIfNeeded();
  const inspect = await cards[1].$$(".inspect-toggle");
  await inspect[0].click();
  await page.waitForTimeout(400);
  await cards[1].screenshot({ path: `${OUT}/card-1-drawer.png` });

  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log("DESKTOP_OVERFLOW", overflowX);
  console.log("ERRORS", JSON.stringify(errors.slice(0, 5)));
  await browser.close();
})().catch((e) => {
  console.error("FATAL", e.message);
  process.exit(1);
});
