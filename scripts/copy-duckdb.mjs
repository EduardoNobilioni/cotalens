// Copia os binários do DuckDB-WASM para public/duckdb.
// Assim o app roda offline, sem CDN e sem depender de versão remota.
import { copyFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const files = [
  "duckdb-mvp.wasm",
  "duckdb-eh.wasm",
  "duckdb-browser-mvp.worker.js",
  "duckdb-browser-eh.worker.js",
  "duckdb-browser-coi.worker.js",
  "duckdb-browser-coi.pthread.worker.js",
];

function findDist() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    const candidate = path.join(dir, "node_modules", "@duckdb", "duckdb-wasm", "dist");
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

const dist = findDist();
if (!dist) {
  console.warn("[copy-duckdb] pacote nao encontrado, pulando");
  process.exit(0);
}

const out = path.join(process.cwd(), "public", "duckdb");
await mkdir(out, { recursive: true });

let copied = 0;
for (const file of files) {
  const from = path.join(dist, file);
  if (!existsSync(from)) {
    console.warn(`[copy-duckdb] ausente: ${file}`);
    continue;
  }
  await copyFile(from, path.join(out, file));
  copied += 1;
}
console.log(`[copy-duckdb] ${copied} arquivos em public/duckdb`);
