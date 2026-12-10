"use client";

import type * as DuckDB from "@duckdb/duckdb-wasm";
import type { QueryResult, Row } from "./types";

const PARQUET_URL = "/data/ceap_2025_2026.parquet";
const PARQUET_VIRTUAL_NAME = "ceap.parquet";

type Status = (message: string, progress?: number) => void;

let dbPromise: Promise<DuckDB.AsyncDuckDBConnection> | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** Serializa as consultas: uma conexão, uma query por vez. */
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

async function readWithProgress(url: string, onStatus?: Status): Promise<Uint8Array> {
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Falha ao baixar o dataset (${response.status})`);

  const total = Number(response.headers.get("content-length") ?? 0);
  if (!response.body) {
    const buffer = new Uint8Array(await response.arrayBuffer());
    onStatus?.("ready", 100);
    return buffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      if (total > 0) onStatus?.("downloading", Math.round((received / total) * 100));
    }
  }

  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  onStatus?.("indexing", 100);
  return out;
}

async function boot(onStatus?: Status): Promise<DuckDB.AsyncDuckDBConnection> {
  onStatus?.("engine", 0);
  const duckdb = (await import("@duckdb/duckdb-wasm")) as typeof DuckDB;

  const bundles: DuckDB.DuckDBBundles = {
    mvp: {
      mainModule: "/duckdb/duckdb-mvp.wasm",
      mainWorker: "/duckdb/duckdb-browser-mvp.worker.js",
    },
    eh: {
      mainModule: "/duckdb/duckdb-eh.wasm",
      mainWorker: "/duckdb/duckdb-browser-eh.worker.js",
    },
  };

  const bundle = await duckdb.selectBundle(bundles);
  if (!bundle.mainWorker) throw new Error("Worker do DuckDB indisponível");

  // A URL do worker vem de /public, então o bundler não a reescreve.
  const workerUrl: string = bundle.mainWorker;
  const worker = new Worker(workerUrl);
  const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
  const db = new duckdb.AsyncDuckDB(logger, worker);

  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

  const buffer = await readWithProgress(PARQUET_URL, onStatus);
  await db.registerFileBuffer(PARQUET_VIRTUAL_NAME, buffer);

  const conn = await db.connect();
  await conn.query(
    `CREATE OR REPLACE VIEW ceap AS SELECT * FROM read_parquet('${PARQUET_VIRTUAL_NAME}');`,
  );

  onStatus?.("ready", 100);
  return conn;
}

export function getConnection(onStatus?: Status): Promise<DuckDB.AsyncDuckDBConnection> {
  if (!dbPromise) {
    dbPromise = boot(onStatus).catch((error) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function normalizeValue(value: unknown): unknown {
  if (typeof value === "bigint") {
    return Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (value && typeof value === "object") {
    if (Array.isArray(value)) return value.map(normalizeValue);
    return String(value);
  }
  return value;
}

function normalizeRow(row: Record<string, unknown>): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(row)) {
    out[key] = normalizeValue(value);
  }
  return out;
}

export async function runQuery(sql: string, timeoutMs = 9000): Promise<QueryResult> {
  return enqueue(async () => {
    const conn = await getConnection();
    const started = performance.now();

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        try {
          conn.cancelSent();
        } catch {
          /* sem query pendente */
        }
        reject(new Error("query_timeout"));
      }, timeoutMs);
    });

    try {
      const table = await Promise.race([conn.query(sql), timeout]);
      const rows = table.toArray().map((row) => normalizeRow(row.toJSON() as Record<string, unknown>));
      const columns = table.schema.fields.map((field) => field.name);
      return { columns, rows, ms: Math.round(performance.now() - started) };
    } finally {
      if (timer) clearTimeout(timer);
    }
  });
}

export async function datasetOverview(): Promise<QueryResult> {
  return runQuery(
    `SELECT
       COUNT(*)::BIGINT                     AS lancamentos,
       COUNT(DISTINCT ideCadastro)::BIGINT  AS deputados,
       ROUND(SUM(vlrLiquido), 2)            AS total_liquido,
       MIN(ano)                             AS ano_inicial,
       MAX(ano)                             AS ano_final
     FROM ceap`,
  );
}
