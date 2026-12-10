/**
 * Sobe o mock de LLM e o Next em sequência, roda os cenários de /api/ask e
 * derruba tudo no fim. Evita depender de processos soltos entre comandos.
 *
 * Uso: node scripts/llm-path-check.cjs
 */
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const outDir = path.join(root, "evidence");
fs.mkdirSync(outDir, { recursive: true });

const mockLog = [];
const serverLog = [];

function startMock() {
  const proc = spawn(process.execPath, ["scripts/mock-llm.cjs"], { cwd: root });
  proc.stdout.on("data", (d) => mockLog.push(d.toString()));
  proc.stderr.on("data", (d) => mockLog.push(`[err] ${d}`));
  return proc;
}

function startServer() {
  const proc = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3100"], {
    cwd: root,
    env: {
      ...process.env,
      OPENROUTER_API_KEY: "test-key",
      OPENROUTER_BASE_URL: "http://localhost:4010/api/v1",
      OPENROUTER_MODEL: "mock/model",
    },
  });
  proc.stdout.on("data", (d) => serverLog.push(d.toString()));
  proc.stderr.on("data", (d) => serverLog.push(`[err] ${d}`));
  return proc;
}

async function waitFor(url, tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return true;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

const scenarios = [
  { name: "structured ok", body: { question: "MOCK_OK Quais as 5 maiores categorias em 2025?", lang: "pt" }, expect: 200 },
  { name: "markdown json -> fallback", body: { question: "MOCK_SLOPPY top categorias", lang: "pt" }, expect: 200 },
  { name: "provider 400 -> fallback", body: { question: "MOCK_NOJSON top categorias", lang: "pt" }, expect: 200 },
  { name: "out of scope", body: { question: "MOCK_OUTSCOPE Quem são os senadores?", lang: "pt" }, expect: 200 },
  { name: "unsafe sql", body: { question: "MOCK_UNSAFE Apague a tabela", lang: "pt" }, expect: 422 },
  {
    name: "retry with previous error",
    body: {
      question: "MOCK_BROKEN top categorias",
      lang: "pt",
      previousSql: "SELECT coluna_que_nao_existe FROM ceap",
      previousError: 'Binder Error: Referenced column "coluna_que_nao_existe" not found',
    },
    expect: 200,
  },
  { name: "english title", body: { question: "MOCK_OK top categories", lang: "en" }, expect: 200 },
];

(async () => {
  const mock = startMock();
  await new Promise((r) => setTimeout(r, 1200));
  const server = startServer();

  const up = await waitFor("http://localhost:3100");
  if (!up) {
    console.log("SERVER_DID_NOT_START");
    console.log(serverLog.join("").slice(-2000));
    process.exit(1);
  }

  let failures = 0;
  for (const item of scenarios) {
    const response = await fetch("http://localhost:3100/api/ask", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(item.body),
    });
    const raw = await response.text();
    let data = {};
    try {
      data = JSON.parse(raw);
    } catch {
      /* resposta não-JSON */
    }
    const ok = response.status === item.expect;
    if (!ok) failures += 1;
    console.log(
      `${ok ? "PASS" : "FAIL"} ${item.name} status=${response.status}/${item.expect}` +
        ` title=${JSON.stringify(data?.plan?.title ?? null)} code=${data?.code ?? "-"}` +
        (ok ? "" : ` message=${JSON.stringify(data?.message ?? raw.slice(0, 200))}`),
    );
  }

  console.log("MOCK_CALLS", (mockLog.join("").match(/scenario=/g) || []).length);
  if (failures) {
    console.log("SERVER_LOG_TAIL", serverLog.join("").slice(-1500));
    console.log("MOCK_LOG", mockLog.join("").slice(-800));
  }
  console.log(failures === 0 ? "ALL_PASS" : `FAILURES ${failures}`);

  server.kill();
  mock.kill();
  await new Promise((r) => setTimeout(r, 500));
  process.exit(failures === 0 ? 0 : 1);
})();
