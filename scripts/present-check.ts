import { SYSTEM_PROMPT } from "../lib/prompt.ts";
import {
  CATEGORY_TICK_INTERVAL,
  barChartHeight,
  displayInterpretation,
  displayTitle,
  initialPanel,
  sameCaption,
  seriesTickPlan,
} from "../lib/present.ts";

const failures: string[] = [];

function check(name: string, ok: boolean): void {
  if (!ok) failures.push(name);
  else console.log("ok", name);
}

const question = "quanto cada UF gastou na CEAP?";

check("junk title becomes the question", displayTitle("topo.", question) === "Quanto cada UF gastou na CEAP?");
check("real title stays", displayTitle("Gasto líquido por UF", question) === "Gasto líquido por UF");
check("gold title stays", displayTitle("As 8 maiores categorias em 2025", question).startsWith("As 8 maiores"));
check("english gold stays", displayTitle("Top 10 parties by spending in 2025", "x").includes("Top 10"));
check("one-word note hidden", displayInterpretation("topo.") === null);
check(
  "full note stays",
  displayInterpretation("Divulgação parlamentar e locação de veículos puxam o topo do ranking.")?.includes("topo do ranking") ===
    true,
);
check("same caption", sameCaption("Quanto cada UF gastou na CEAP?", question));
check("table when no axis", initialPanel("bar", null, 0, 12) === "table");
check("table when chart type is table", initialPanel("table", "uf", 1, 12) === "table");
check("table when kpi", initialPanel("kpi", null, 0, 1) === "table");
check("chart when bars exist", initialPanel("bar", "uf", 1, 27) === "chart");
check("all category ticks", CATEGORY_TICK_INTERVAL === 0);

const ufs = Array.from({ length: 27 }, (_, index) => (index === 0 ? "SP" : "MG"));
const ufHeight = barChartHeight(ufs, false);
check("27 short labels get a band each", ufHeight >= 27 * 32 + 48);

const long = Array.from({ length: 8 }, () => "Divulgação da atividade parlamentar");
check("long labels get a taller band", barChartHeight(long, false) >= 8 * 46 + 48);

check("months are not skipped", seriesTickPlan(24).interval === 0 && seriesTickPlan(24).angle !== 0);
check("short series stays flat", seriesTickPlan(6).interval === 0 && seriesTickPlan(6).angle === 0);

check("prompt keeps full UF list", SYSTEM_PROMPT.includes("No CEAP são 27"));
check("prompt still caps open rankings", SYSTEM_PROMPT.includes("no máximo 20"));
check("prompt still caps detail tables", SYSTEM_PROMPT.includes("no máximo 50"));
check("prompt example has no limit on UF", /Quanto cada UF gastou\?[\s\S]*GROUP BY uf\s*\nORDER BY total DESC\s*\n/.test(SYSTEM_PROMPT));
check("old blanket limit rule is gone", !SYSTEM_PROMPT.includes("Sempre aplique LIMIT: no máximo 20 em rankings, 50 em tabelas detalhadas."));

if (failures.length) {
  console.error("FAIL", failures.join(", "));
  process.exit(1);
}
console.log("present-check passed");
