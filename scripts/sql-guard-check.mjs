/**
 * Casos que a guarda de SQL tem de recusar, e os que as perguntas de ouro usam.
 * Roda direto no fonte (Node apaga os tipos). Os checks da API e do LLM chamam este arquivo.
 */
import { guardSql } from "../lib/sql-guard.ts";
import { resolveOpenRouterBaseURL, OPENROUTER_OFFICIAL } from "../lib/openrouter-base.ts";

const allow = [
  ["ceap", "SELECT * FROM ceap"],
  ["alias", "SELECT * FROM ceap AS c WHERE c.ano = 2025"],
  ["quoted", 'SELECT * FROM "ceap"'],
  ["cte", "WITH t AS (SELECT * FROM ceap) SELECT * FROM t"],
  ["cte chain", "WITH a AS (SELECT * FROM ceap), b AS (SELECT * FROM a) SELECT * FROM b JOIN ceap ON true"],
  ["gold categories", "SELECT txtDescricao AS categoria FROM ceap WHERE ano = 2025 GROUP BY txtDescricao"],
  [
    "top per party",
    "WITH ranked AS (SELECT sgPartido AS partido, txNomeParlamentar AS deputado, ROUND(SUM(vlrLiquido), 2) AS total, ROW_NUMBER() OVER (PARTITION BY sgPartido ORDER BY SUM(vlrLiquido) DESC) AS rn FROM ceap WHERE is_lideranca = false GROUP BY sgPartido, txNomeParlamentar) SELECT partido, deputado, total FROM ranked WHERE rn = 1 ORDER BY total DESC LIMIT 20",
  ],
  ["comment url", "SELECT * FROM ceap -- https://exemplo.invalid\nWHERE ano = 2025"],
  ["word in text", "SELECT * FROM ceap WHERE txtFornecedor = 'read_csv'"],
];

const block = [
  ["http", "SELECT * FROM ceap WHERE x = 'http://evil.example/a'", "remote_url"],
  ["https", "SELECT * FROM ceap WHERE x = 'https://evil.example/a'", "remote_url"],
  ["s3", "SELECT * FROM ceap WHERE x = 's3://bucket/a'", "remote_url"],
  ["file", "SELECT * FROM ceap WHERE x = 'file:///tmp/a'", "remote_url"],
  ["read_csv", "SELECT * FROM read_csv('a.csv')", "file_function:read_csv"],
  ["read_parquet", "SELECT * FROM read_parquet('a.parquet')", "file_function:read_parquet"],
  ["read_json", "SELECT * FROM read_json('a.json')", "file_function:read_json"],
  ["read_blob", "SELECT * FROM read_blob('a.bin')", "file_function:read_blob"],
  ["read_text", "SELECT * FROM read_text('a.txt')", "file_function:read_text"],
  ["glob", "SELECT * FROM glob('*.parquet')", "file_function:glob"],
  ["httpfs", "SELECT * FROM ceap, httpfs('x')", "file_function:httpfs"],
  ["parquet_scan", "SELECT * FROM parquet_scan('a.parquet')", "file_function:parquet_scan"],
  ["csv_auto", "SELECT * FROM csv_auto('a.csv')", "file_function:csv_auto"],
  ["read_csv_auto", "SELECT * FROM read_csv_auto('a.csv')", "file_function:read_csv"],
  ["other table", "SELECT * FROM senadores", "external_table:senadores"],
  ["join", "SELECT * FROM ceap JOIN segredos ON true", "external_table:segredos"],
  ["comma", "SELECT * FROM ceap, segredos", "external_table:segredos"],
  ["drop", "DROP TABLE ceap", "not_a_select"],
];

let failures = 0;

for (const [name, sql] of allow) {
  const result = guardSql(sql);
  const ok = result.ok === true;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} allow ${name}${ok ? "" : ` reason=${result.reason}`}`);
}

for (const [name, sql, reason] of block) {
  const result = guardSql(sql);
  const ok = result.ok === false && result.reason === reason;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} block ${name} reason=${result.reason ?? "-"}/${reason}`);
}

const baseCases = [
  ["prod official", { NODE_ENV: "production" }, OPENROUTER_OFFICIAL],
  ["prod ignores remote", { NODE_ENV: "production", OPENROUTER_BASE_URL: "https://evil.example/api/v1" }, OPENROUTER_OFFICIAL],
  ["prod keeps local mock", { NODE_ENV: "production", OPENROUTER_BASE_URL: "http://127.0.0.1:4010/api/v1" }, "http://127.0.0.1:4010/api/v1"],
  ["dev uses override", { NODE_ENV: "development", OPENROUTER_BASE_URL: "http://localhost:4010/api/v1" }, "http://localhost:4010/api/v1"],
];

for (const [name, env, expect] of baseCases) {
  const got = resolveOpenRouterBaseURL(env);
  const ok = got === expect;
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"} base ${name} got=${got}`);
}

console.log(failures === 0 ? "ALL_PASS" : `FAILURES ${failures}`);
process.exit(failures === 0 ? 0 : 1);
