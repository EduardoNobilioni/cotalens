#!/usr/bin/env python3
"""Baixa os CSVs oficiais da CEAP (Câmara dos Deputados) e gera o Parquet do CotaLens.

Uso:
    python scripts/build_parquet.py            # usa cache em .cache/ quando existir
    python scripts/build_parquet.py --refresh  # baixa de novo

Saída:
    public/data/ceap_2025_2026.parquet
    public/data/dataset-meta.json
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import urllib.request
import zipfile
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
OUT_DIR = ROOT / "public" / "data"
OUT_PARQUET = OUT_DIR / "ceap_2025_2026.parquet"
OUT_META = OUT_DIR / "dataset-meta.json"

BASE_URL = "https://www.camara.leg.br/cotas/Ano-{year}.csv.zip"
YEARS = (2025, 2026)
USER_AGENT = "CotaLens/1.0 (open source; github.com/EduardoNobilioni)"

KEEP = [
    "ideCadastro",
    "txNomeParlamentar",
    "sgPartido",
    "sgUF",
    "txtDescricao",
    "txtFornecedor",
    "txtCNPJCPF",
    "vlrLiquido",
    "vlrDocumento",
    "vlrGlosa",
    "numMes",
    "numAno",
]

MONEY = ["vlrLiquido", "vlrDocumento", "vlrGlosa"]


def download(year: int, refresh: bool) -> Path:
    CACHE.mkdir(exist_ok=True)
    target = CACHE / f"Ano-{year}.csv.zip"
    if target.exists() and not refresh:
        print(f"[cache] {target.name} ({target.stat().st_size / 1e6:.1f} MB)")
        return target

    url = BASE_URL.format(year=year)
    print(f"[baixando] {url}")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=180) as resp:
        data = resp.read()
    target.write_bytes(data)
    print(f"[ok] {target.name} ({len(data) / 1e6:.1f} MB)")
    return target


def read_year(zip_path: Path, year: int) -> pd.DataFrame:
    with zipfile.ZipFile(zip_path) as zf:
        inner = zf.namelist()[0]
    df = pd.read_csv(
        zip_path,
        sep=";",
        encoding="utf-8-sig",
        dtype=str,
        quotechar='"',
        na_values=[""],
        keep_default_na=False,
        compression="zip",
        low_memory=False,
    )
    print(f"[{year}] {len(df):,} linhas, {len(df.columns)} colunas ({inner})")
    missing = [c for c in KEEP if c not in df.columns]
    if missing:
        raise SystemExit(f"colunas ausentes no CSV {year}: {missing}")
    return df[KEEP].copy()


def to_number(series: pd.Series) -> pd.Series:
    """Aceita '1.234,56', '1234.56', '1467' e vazio. Devolve float."""
    s = series.astype("string").str.strip()
    has_comma = s.str.contains(",", na=False)
    s = s.where(~has_comma, s.str.replace(".", "", regex=False).str.replace(",", ".", regex=False))
    return pd.to_numeric(s, errors="coerce")


def clean_text(series: pd.Series) -> pd.Series:
    s = series.astype("string").str.replace(r"\s+", " ", regex=True).str.strip()
    return s.replace({"": pd.NA, "nan": pd.NA, "None": pd.NA})


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--refresh", action="store_true", help="força novo download")
    args = parser.parse_args()

    frames = []
    sources = {}
    for year in YEARS:
        zip_path = download(year, args.refresh)
        sources[str(year)] = {
            "file": zip_path.name,
            "bytes": zip_path.stat().st_size,
            "sha256": hashlib.sha256(zip_path.read_bytes()).hexdigest(),
            "url": BASE_URL.format(year=year),
        }
        frames.append(read_year(zip_path, year))

    df = pd.concat(frames, ignore_index=True)

    # 1) valores monetários (separador decimal brasileiro)
    for col in MONEY:
        df[col] = to_number(df[col])
    df["numMes"] = pd.to_numeric(df["numMes"], errors="coerce").astype("Int8")
    df["numAno"] = pd.to_numeric(df["numAno"], errors="coerce").astype("Int16")
    df["ideCadastro"] = pd.to_numeric(df["ideCadastro"], errors="coerce").astype("Int32")

    # 2) datas fora de 2025-2026 e linhas sem valor saem
    df = df[df["numAno"].isin(YEARS)]
    df = df[df["vlrLiquido"].notna()]

    # 3) texto normalizado
    for col in ["txNomeParlamentar", "txtDescricao", "txtFornecedor"]:
        df[col] = clean_text(df[col])
    df["sgPartido"] = clean_text(df["sgPartido"]).str.upper().fillna("SEM PARTIDO")
    uf = clean_text(df["sgUF"]).str.upper()
    uf = uf.where(~uf.isin(["NA", "-", "N/A"]), pd.NA)
    df["sgUF"] = uf

    # 4) CNPJ/CPF só dígitos, NULL quando vazio
    cnpj = df["txtCNPJCPF"].astype("string").str.replace(r"\D", "", regex=True)
    df["txtCNPJCPF"] = cnpj.where(cnpj.str.len() > 0, pd.NA)
    # fornecedor vazio herda o documento, para não agrupar tudo em nulo
    df["txtFornecedor"] = df["txtFornecedor"].fillna("NÃO INFORMADO")

    # 5) derivadas contábeis (não excluir estornos nem lideranças)
    df["is_estorno"] = df["vlrLiquido"] < 0
    df["is_lideranca"] = df["ideCadastro"].isna() | df["sgUF"].isna()

    df = df.rename(columns={"numMes": "mes", "numAno": "ano"})
    df = df[
        [
            "ideCadastro",
            "txNomeParlamentar",
            "sgPartido",
            "sgUF",
            "txtDescricao",
            "txtFornecedor",
            "txtCNPJCPF",
            "vlrLiquido",
            "vlrDocumento",
            "vlrGlosa",
            "mes",
            "ano",
            "is_estorno",
            "is_lideranca",
        ]
    ]
    df = df.sort_values(["ano", "mes", "ideCadastro"], kind="stable").reset_index(drop=True)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    df.to_parquet(OUT_PARQUET, engine="pyarrow", compression="snappy", index=False)

    meta = {
        "dataset": "CEAP - Cota para o Exercício da Atividade Parlamentar",
        "publisher": "Câmara dos Deputados - Dados Abertos",
        "url": "https://dadosabertos.camara.leg.br/",
        "years": list(YEARS),
        "rows": int(len(df)),
        "columns": list(df.columns),
        "parquet_bytes": OUT_PARQUET.stat().st_size,
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "retention_notice_days": 90,
        "leadership_rows": int(df["is_lideranca"].sum()),
        "refund_rows": int(df["is_estorno"].sum()),
        "total_net": round(float(df["vlrLiquido"].sum()), 2),
        "sources": sources,
    }
    OUT_META.write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")

    print()
    print(f"[parquet] {OUT_PARQUET} ({OUT_PARQUET.stat().st_size / 1e6:.2f} MB)")
    print(f"[linhas] {len(df):,} | liderança {meta['leadership_rows']:,} | estornos {meta['refund_rows']:,}")
    print(f"[total líquido] R$ {meta['total_net']:,.2f}")
    print(f"[meta] {OUT_META}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
