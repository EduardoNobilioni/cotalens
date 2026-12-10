import pandas as pd

df = pd.read_parquet("public/data/ceap_2025_2026.parquet")
print("linhas", len(df))
print("\nCATEGORIAS")
for c, n in df["txtDescricao"].value_counts().items():
    print(f"  {n:>7,}  {c}")

d25 = df[df["ano"] == 2025]
print("\nTOP 8 CATEGORIAS 2025")
print(d25.groupby("txtDescricao")["vlrLiquido"].sum().sort_values(ascending=False).head(8).round(2).to_string())

print("\nUF 2025 (nao-lideranca)")
x = d25[~d25["is_lideranca"]]
g = x.groupby("sgUF").agg(total=("vlrLiquido", "sum"), dep=("ideCadastro", "nunique"))
g["media"] = g["total"] / g["dep"]
print(g.loc[["SP", "RJ", "MG", "BA", "RS"]].round(2).to_string())

print("\nTOP 10 PARTIDOS 2025")
g2 = x.groupby("sgPartido").agg(total=("vlrLiquido", "sum"), dep=("ideCadastro", "nunique"))
g2["media"] = g2["total"] / g2["dep"]
print(g2.sort_values("total", ascending=False).head(10).round(2).to_string())

print("\nTOP 10 FORNECEDORES 2025")
s = d25[d25["vlrLiquido"] > 0].copy()
s["fid"] = s["txtCNPJCPF"].fillna(s["txtFornecedor"])
g3 = s.groupby("fid").agg(total=("vlrLiquido", "sum"), notas=("vlrLiquido", "size"), nome=("txtFornecedor", "max"))
print(g3.sort_values("total", ascending=False).head(10).round(2).to_string())

print("\nESTORNOS/GLOSAS 2025 por mes")
e = d25.groupby("mes").apply(
    lambda d: pd.Series({
        "estornos": d.loc[d["is_estorno"], "vlrLiquido"].sum(),
        "glosas": d["vlrGlosa"].sum(),
        "qtd": int(d["is_estorno"].sum()),
    }),
    include_groups=False,
)
print(e.round(2).to_string())

print("\nDIVULGACAO / PASSAGENS mensal")
for cat in ["DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR", "PASSAGEM AÉREA - SIGEPA"]:
    sub = df[df["txtDescricao"] == cat]
    print(f"  {cat}: {len(sub):,} linhas")
    print(sub.groupby(["ano", "mes"])["vlrLiquido"].sum().round(2).to_string())
