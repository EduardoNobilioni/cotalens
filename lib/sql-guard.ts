/**
 * Guarda de SQL do CotaLens.
 *
 * Regras (a mesma função roda no cliente e no servidor):
 *   1. aceita apenas UMA instrução que comece com SELECT ou WITH;
 *   2. recusa DDL/DML e funções que leem arquivo ou rede;
 *   3. recusa URL (http, https, s3, file), mesmo dentro de texto;
 *   4. FROM e JOIN só podem citar a view `ceap` ou um CTE do próprio WITH;
 *   5. limita o resultado a MAX_ROWS linhas, sempre.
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

const FILE_FNS = [
  "read_csv",
  "read_parquet",
  "read_json",
  "read_blob",
  "read_text",
  "glob",
  "httpfs",
  "parquet_scan",
  "csv_auto",
];

const FORBIDDEN_RE = new RegExp(`\\b(${FORBIDDEN.join("|")})\\b`, "i");
const FILE_FN_RE = new RegExp(`\\b(${FILE_FNS.join("|")})\\w*\\b`, "i");
const URL_RE = /(?:https?:\/\/|s3:\/\/|file:\/\/)/i;

const CLAUSE = new Set([
  "where",
  "group",
  "order",
  "limit",
  "having",
  "union",
  "except",
  "intersect",
  "window",
  "qualify",
  "on",
  "using",
  "left",
  "right",
  "inner",
  "full",
  "cross",
  "join",
  "select",
  "from",
  "offset",
  "fetch",
  "lateral",
  "pivot",
  "unpivot",
]);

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

function stripComments(sql: string): string {
  return sql.replace(/--[^\n]*/g, " ").replace(/\/\*[\s\S]*?\*\//g, " ");
}

function cteNames(code: string): Set<string> {
  const names = new Set<string>();
  if (!/^\s*with\b/i.test(code)) return names;
  const re = /\b([A-Za-z_][\w]*)\s+as\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(code))) names.add(match[1].toLowerCase());
  return names;
}

/** Lê os alvos de FROM/JOIN. Subconsulta (`FROM (`) é ignorada aqui: o FROM de dentro aparece sozinho. */
function tableRefs(code: string): string[] | { error: string } {
  const refs: string[] = [];
  const re = /\b(?:from|join)\b/gi;
  let match: RegExpExecArray | null;

  while ((match = re.exec(code))) {
    let i = match.index + match[0].length;

    const readRef = (): string | null | "__bad__" => {
      while (code[i] && /\s/.test(code[i])) i += 1;
      if (!code[i] || code[i] === ")") return null;
      if (code[i] === "(") return null;

      const ident = /^("([^"]+)"|[A-Za-z_][\w]*)/.exec(code.slice(i));
      if (!ident) return "__bad__";
      i += ident[0].length;
      let name = (ident[2] ?? ident[1]).toLowerCase();

      while (code[i] && /\s/.test(code[i])) i += 1;
      if (code[i] === ".") {
        i += 1;
        while (code[i] && /\s/.test(code[i])) i += 1;
        const part = /^("([^"]+)"|[A-Za-z_][\w]*)/.exec(code.slice(i));
        if (!part) return "__bad__";
        i += part[0].length;
        name = `${name}.${(part[2] ?? part[1]).toLowerCase()}`;
      }

      while (code[i] && /\s/.test(code[i])) i += 1;
      if (code[i] === "(") return `fn:${name}`;

      const rest = code.slice(i);
      const asAlias = /^\s+as\s+("([^"]+)"|[A-Za-z_][\w]*)/i.exec(rest);
      if (asAlias) {
        i += asAlias[0].length;
      } else {
        const bare = /^\s+("([^"]+)"|[A-Za-z_][\w]*)/.exec(rest);
        if (bare) {
          const word = (bare[2] ?? bare[1]).toLowerCase();
          if (!CLAUSE.has(word)) i += bare[0].length;
        }
      }
      return name;
    };

    const first = readRef();
    if (first === "__bad__") return { error: "unparsed_from" };
    if (first) refs.push(first);

    while (true) {
      while (code[i] && /\s/.test(code[i])) i += 1;
      if (code[i] !== ",") break;
      i += 1;
      const next = readRef();
      if (next === "__bad__" || !next) return { error: "unparsed_from" };
      refs.push(next);
    }
  }

  return refs;
}

export function guardSql(raw: string): SqlCheck {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, reason: "empty" };
  }

  const sql = raw.trim().replace(/;\s*$/, "").trim();
  const commentsGone = stripComments(sql);
  const code = stripLiterals(sql);

  if (code.includes(";")) {
    return { ok: false, reason: "multiple_statements" };
  }

  if (!/^\s*(select|with)\b/i.test(code)) {
    return { ok: false, reason: "not_a_select" };
  }

  if (URL_RE.test(commentsGone)) {
    return { ok: false, reason: "remote_url" };
  }

  const fileFn = code.match(FILE_FN_RE);
  if (fileFn) {
    return { ok: false, reason: `file_function:${fileFn[1].toLowerCase()}` };
  }

  const forbidden = code.match(FORBIDDEN_RE);
  if (forbidden) {
    return { ok: false, reason: `forbidden_keyword:${forbidden[1].toLowerCase()}` };
  }

  const allowed = cteNames(code);
  allowed.add("ceap");
  const refs = tableRefs(code);
  if ("error" in refs) {
    return { ok: false, reason: refs.error };
  }
  for (const ref of refs) {
    if (ref.startsWith("fn:")) {
      return { ok: false, reason: `file_function:${ref.slice(3)}` };
    }
    if (!allowed.has(ref)) {
      return { ok: false, reason: `external_table:${ref}` };
    }
  }

  const executable = `SELECT * FROM (\n${sql}\n) AS "result"\nLIMIT ${MAX_ROWS}`;
  return { ok: true, sql, executable };
}

/** Uma linha por vez: o SQL pode ser exibido com realce sem quebrar layout. */
export function oneLine(sql: string, max = 160): string {
  const flat = sql.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}
