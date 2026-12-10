/** Tipos que o DuckDB coloca no começo de um erro real. Texto solto não entra. */
const DUCKDB_ERROR_KINDS = [
  "Autoload",
  "Binder",
  "Catalog",
  "Connection",
  "Constraint",
  "Conversion",
  "Decimal",
  "Dependency",
  "Divide by Zero",
  "Executor",
  "Expression",
  "Fatal",
  "HTTP",
  "IO",
  "Internal",
  "Interrupt",
  "Invalid Input",
  "Invalid Type",
  "Invalid",
  "Mismatch Type",
  "Not implemented",
  "Null Pointer",
  "Object Size",
  "Out of Memory",
  "Out of Range",
  "Parameter Not Allowed",
  "Parameter Not Resolved",
  "Parser",
  "Permission",
  "Sequence",
  "Serialization",
  "Syntax",
  "Transaction",
  "Unknown Type",
];

const DUCKDB_ERROR_RE = new RegExp(
  `^(?:query_timeout|(?:${DUCKDB_ERROR_KINDS.map((kind) => kind.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}) Error\\b)`,
);

/** No máximo 900 caracteres, e só se o texto começa como erro do DuckDB ou o nosso timeout. */
export function duckDbErrorText(value) {
  if (typeof value !== "string") return null;
  const text = value.replace(/\u0000/g, "").trim().slice(0, 900);
  if (!text || !DUCKDB_ERROR_RE.test(text)) return null;
  return text;
}
