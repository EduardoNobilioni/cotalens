import pandas as pd

df = pd.read_csv(
    ".cache/Ano-2025.csv.zip",
    sep=";",
    encoding="utf-8-sig",
    dtype=str,
    quotechar='"',
    na_values=[""],
    keep_default_na=False,
)
print("shape", df.shape)
print("uf", sorted(df["sgUF"].dropna().unique())[:40])
print("ideCadastro null", df["ideCadastro"].isna().sum())
print("sgUF == NA", (df["sgUF"] == "NA").sum())
print("amostra vlrLiquido", df["vlrLiquido"].head(8).tolist())
print("com virgula", df["vlrLiquido"].astype(str).str.contains(",").sum())
print("negativos", df["vlrLiquido"].astype(str).str.startswith("-").sum())
print("categorias", df["txtDescricao"].nunique())
print("partidos", sorted(df["sgPartido"].dropna().unique())[:12])
print("cnpj sample", df["txtCNPJCPF"].dropna().head(5).tolist())
print("meses", sorted(df["numMes"].dropna().unique()))
