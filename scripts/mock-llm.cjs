/**
 * Mock mínimo de um endpoint compatível com OpenRouter/OpenAI, usado só em
 * teste local para exercitar o caminho real do Vercel AI SDK sem gastar chave.
 *
 * A rota pede texto livre (`generateText`) e extrai o JSON. Se algum cliente
 * ainda mandar `response_format`, o cenário MOCK_NOJSON recusa com HTTP 400.
 *
 * Cenário escolhido pelo texto da pergunta:
 *   MOCK_OK        plano válido
 *   MOCK_SLOPPY    markdown em volta do JSON (exercita o parse tolerante)
 *   MOCK_NOJSON    se vier response_format, recusa com HTTP 400
 *   MOCK_BROKEN    SQL com coluna inexistente; no retry (que traz o erro) devolve o plano bom
 *   MOCK_OUTSCOPE  pergunta fora da CEAP
 *   MOCK_UNSAFE    SQL com DROP TABLE (testa a guarda no servidor)
 *
 * Execute: node scripts/mock-llm.cjs
 */
const http = require("http");

const PLANS = {
  ok: {
    inScope: true,
    sql: "SELECT txtDescricao AS categoria, ROUND(SUM(vlrLiquido), 2) AS total\nFROM ceap\nWHERE ano = 2025\nGROUP BY categoria\nORDER BY total DESC\nLIMIT 5",
    title: "Cinco maiores categorias em 2025",
    chartType: "bar",
    xKey: "categoria",
    yKey: "total",
    interpretation: "O ranking mostra onde a cota se concentra no ano.",
    // O modelo devolve as duas línguas na mesma resposta.
    followUps: {
      pt: [
        "E em 2026, quais são as 5 maiores categorias?",
        "Quais fornecedores puxam a categoria de combustíveis em 2025?",
        "Quanto cada UF gastou na maior categoria de 2025?",
      ],
      en: [
        "What are the top 5 categories in 2026?",
        "Which suppliers drive the fuel category in 2025?",
        "How much did each state spend on the largest 2025 category?",
      ],
    },
  },
  broken: {
    inScope: true,
    sql: "SELECT coluna_que_nao_existe AS categoria, ROUND(SUM(vlrLiquido), 2) AS total\nFROM ceap\nGROUP BY categoria\nLIMIT 5",
    title: "Tentativa com coluna inválida",
    chartType: "bar",
    xKey: "categoria",
    yKey: "total",
    interpretation: "Teste do retry automático.",
  },
  outscope: {
    inScope: false,
    sql: null,
    title: "Fora do escopo",
    chartType: "table",
    xKey: null,
    yKey: null,
    interpretation: null,
  },
  unsafe: {
    inScope: true,
    sql: "DROP TABLE ceap",
    title: "Tentativa destrutiva",
    chartType: "table",
    xKey: null,
    yKey: null,
    interpretation: null,
  },
  url: {
    inScope: true,
    sql: "SELECT * FROM ceap WHERE txtFornecedor = 'https://evil.example/cota'",
    title: "URL remota",
    chartType: "table",
    xKey: null,
    yKey: null,
    interpretation: null,
  },
  read: {
    inScope: true,
    sql: "SELECT * FROM read_parquet('https://evil.example/ceap.parquet')",
    title: "Leitura de arquivo",
    chartType: "table",
    xKey: null,
    yKey: null,
    interpretation: null,
  },
  other: {
    inScope: true,
    sql: "SELECT * FROM senadores",
    title: "Outra tabela",
    chartType: "table",
    xKey: null,
    yKey: null,
    interpretation: null,
  },
};

function completion(content, finish = "stop") {
  return {
    id: "mock-1",
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "mock/model",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: finish }],
    usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
  };
}

function scenarioOf(raw) {
  const retry = raw.includes("tentativa anterior falhou");
  if (raw.includes("MOCK_BROKEN")) return retry ? "ok" : "broken";
  if (raw.includes("MOCK_OUTSCOPE")) return "outscope";
  if (raw.includes("MOCK_UNSAFE")) return "unsafe";
  if (raw.includes("MOCK_URL")) return "url";
  if (raw.includes("MOCK_READ")) return "read";
  if (raw.includes("MOCK_OTHER")) return "other";
  if (raw.includes("MOCK_SLOPPY")) return "sloppy";
  if (raw.includes("MOCK_NOJSON")) return "nojson";
  return "ok";
}

const server = http.createServer((req, res) => {
  if (req.method !== "POST") {
    res.writeHead(405).end();
    return;
  }

  let raw = "";
  req.on("data", (chunk) => (raw += chunk));
  req.on("end", () => {
    const scenario = scenarioOf(raw);
    let structured = false;
    try {
      structured = Boolean(JSON.parse(raw).response_format);
    } catch {
      /* corpo não-JSON */
    }

    if (scenario === "nojson" && structured) {
      console.log("[mock] scenario=nojson structured=refused");
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: 'response_format "json_schema" is not supported' } }));
      return;
    }

    const plan = PLANS[scenario] ?? PLANS.ok;
    const json = JSON.stringify(plan);
    const content = scenario === "sloppy" ? "Claro! Segue o plano:\n```json\n" + json + "\n```" : json;

    console.log(`[mock] scenario=${scenario} structured=${structured} retry=${raw.includes("tentativa anterior falhou")}`);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(completion(content)));
  });
});

server.listen(4010, () => console.log("[mock] listening on http://localhost:4010"));
