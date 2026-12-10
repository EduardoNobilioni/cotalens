/**
 * Guarda de SQL do CotaLens.
 *
 * Regras (defesa em profundidade: a mesma função roda no cliente e é aplicada
 * ao plano que volta da IA):
 *   1. aceita apenas UMA instrução que comece com SELECT ou WITH;
 *   2. recusa qualquer palavra de DDL/DML/administração;
 *   3. recusa `;` extra (statement stacking);
 *   4. limita o resultado a MAX_ROWS linhas, sempre.
 *
 * O banco é local (DuckDB-WASM) sobre um Parquet público e somente leitura,
 * então não existe superfície de escrita, rede ou credencial no SQL.
 */

export const MAX_ROWS = 5000;

const FORBIDDEN = [
  "insert",
  "update",
  "delete",
  "drop",
  "alter",
  "create",
  "attach",
  "detach",
  "copy",
  "export",
  "import",
  "pragma",
  "install",
  "load",
  "call",
  "vacuum",
  "checkpoint",
  "truncate",
  "grant",
  "revoke",
  "replace",
  "begin",
  "commit",
  "rollback",
];

const FORBIDDEN_RE = new RegExp(`\\b(${FORBIDDEN.join("|")})\\b`, "i");

export interface SqlCheck {
  ok: boolean;
  /** SQL exatamente como veio, sem `;` final. É o que a gaveta exibe. */
  sql?: string;
  /** SQL com o LIMIT de segurança aplicado. É o que roda no DuckDB. */
  executable?: string;
  reason?: string;
}

/** Remove comentários e o conteúdo de literais de texto, para inspecionar só o código. */
function stripLiterals(sql: string): string {
  return sql
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/'(?:[^']|'')*'/g, "''");
}

export function guardSql(raw: string): SqlCheck {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, reason: "empty" };
  }

  const sql = raw.trim().replace(/;\s*$/, "").trim();
  const code = stripLiterals(sql);

  if (code.includes(";")) {
    return { ok: false, reason: "multiple_statements" };
  }

  if (!/^\s*(select|with)\b/i.test(code)) {
    return { ok: false, reason: "not_a_select" };
  }

  const forbidden = code.match(FORBIDDEN_RE);
  if (forbidden) {
    return { ok: false, reason: `forbidden_keyword:${forbidden[1].toLowerCase()}` };
  }

  const executable = `SELECT * FROM (\n${sql}\n) AS "result"\nLIMIT ${MAX_ROWS}`;

  return { ok: true, sql, executable };
}

/** Uma linha por vez: o SQL pode ser exibido com realce sem quebrar layout. */
export function oneLine(sql: string, max = 160): string {
  const flat = sql.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
