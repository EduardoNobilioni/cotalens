# CotaLens

**[Acessar aplicação ao vivo](https://cotalens.vercel.app)** · **Dados abertos (CEAP 2025–2026)** · **DuckDB-WASM no navegador**

Explorador em linguagem natural da **CEAP** — a Cota para o Exercício da Atividade
Parlamentar da Câmara dos Deputados do Brasil. Você faz uma pergunta; o app pede a
um LLM **apenas um `SELECT`**, valida esse SQL, executa no seu navegador com
DuckDB-WASM sobre o Parquet oficial e monta KPIs, gráficos e tabelas a partir do
resultado real.

<p>
  <img src="docs/screenshots/desktop-grafico-dark.png" alt="CotaLens — gráfico interativo da CEAP" width="49%" />
  <img src="docs/screenshots/desktop-drawer-sql.png" alt="CotaLens — gaveta Inspecionar dados com SQL auditável" width="49%" />
</p>
<p>
  <img src="docs/screenshots/mobile-graficos.png" alt="CotaLens no celular, com os gráficos da CEAP" width="280" />
</p>

Nenhum registro sai do seu computador. Ao modelo vão somente a pergunta e o
schema da base.

```
pergunta ──► LLM (só devolve SQL + forma do gráfico)
              │
              ▼
        guarda de SQL (SELECT único, sem DDL/DML, LIMIT forçado)
              │
              ▼
        DuckDB-WASM no navegador ──► Parquet da Câmara (305.856 linhas, 4,6 MB)
              │
              ▼
        KPIs + gráfico + tabela + gaveta "Inspecionar dados"
```

## Rodar

```bash
npm i
npm run dev
```

Abra http://localhost:3000. **Sem nenhuma chave de IA**, o app já funciona: as seis
perguntas sugeridas são respondidas pelo modo demo em cache, com SQL escrito à mão
e executado no DuckDB real. A base é baixada uma vez para o cache do navegador.

Para perguntas livres (fora das seis sugestões), crie `.env.local` a partir de
`.env.example` e preencha a chave:

```bash
cp .env.example .env.local
# OPENROUTER_API_KEY=sk-or-...
```

Opcional: `OPENROUTER_MODEL` (padrão `google/gemma-4-26b-a4b-it:free`),
`OPENROUTER_FALLBACK_MODELS` (até 2, também em produção; padrão
`google/gemma-4-31b-it:free,openrouter/free`) e `OPENROUTER_BASE_URL`
para apontar a um gateway compatível.

Se a chave faltar, estourar o limite do provedor gratuito (429) ou o modelo
devolver algo inválido, o app avisa na conversa e continua utilizável no modo demo.

```bash
npm run build     # build de produção
npm run typecheck # tsc --noEmit
npm run data      # reconstrói o Parquet a partir dos CSVs oficiais (Python)
```

### Verificação

As checagens usam Playwright (já em `devDependencies`) e sobem os servidores que
precisam:

```bash
npm run check:api    # mock de LLM + app: 7 cenários de /api/ask
npm run check:llm    # E2E: pergunta livre, retry automático, escopo, SQL proibido
npm start            # em outro terminal, para a checagem visual do modo demo
npm run check:demo   # 6 perguntas de ouro, tema, idioma, mobile, SQL na gaveta
```

O mock (`scripts/mock-llm.cjs`) responde como um provedor compatível com OpenRouter:
devolve JSON em texto, também dentro de markdown, e recusa `response_format` quando
o cenário pede. Nenhuma checagem gasta créditos de IA.

## O que dá para perguntar

- ranking de categorias, partidos, UFs e fornecedores;
- evolução mensal de uma ou duas categorias lado a lado;
- média por deputado, com exclusão de lideranças e bancadas;
- estornos (valores negativos) e glosas;
- recortes por ano, mês, partido, UF, fornecedor ou trecho de categoria.

Perguntas fora da CEAP (senadores, emendas, salários, eleições) são recusadas pelo
modelo com uma mensagem de escopo, sem gerar SQL.

## Como o SQL é contido

O banco é local e somente leitura, então não existe credencial nem superfície de
escrita. Ainda assim o SQL passa por duas checagens independentes (servidor e
cliente), em `lib/sql-guard.ts`:

1. uma única instrução, obrigatoriamente iniciada por `SELECT` ou `WITH`;
2. recusa de `INSERT/UPDATE/DELETE/DROP/ALTER/CREATE/ATTACH/COPY/PRAGMA/...`;
3. recusa de `;` extra (statement stacking), ignorando literais e comentários;
4. execução sempre embrulhada em `SELECT * FROM (...) LIMIT 5000`, com timeout de 9 s
   e cancelamento da query no worker.

Se a consulta falhar no DuckDB, o erro real volta ao modelo em **uma** tentativa
automática de correção. Persistindo o erro, o card mostra a mensagem e o SQL na
gaveta para auditoria.

## Dados

Fonte: [Dados Abertos da Câmara dos Deputados](https://dadosabertos.camara.leg.br/)
— arquivos `Ano-2025.csv.zip` e `Ano-2026.csv.zip` de
`https://www.camara.leg.br/cotas/`.

| item | valor |
| --- | --- |
| linhas | 305.856 |
| anos | 2025–2026 |
| total líquido | R$ 391.403.748,29 |
| linhas de liderança | 1.619 |
| estornos | 47 |

O pipeline em `scripts/build_parquet.py` baixa os CSVs, normaliza e grava
`public/data/ceap_2025_2026.parquet`. Colunas expostas na view `ceap`:

| coluna | tipo | observação |
| --- | --- | --- |
| `ideCadastro` | INT | id do deputado; nulo em linhas de liderança |
| `txNomeParlamentar` | VARCHAR | nome do deputado ou da liderança (`LID.GOV-CD`) |
| `sgPartido` | VARCHAR | sigla do partido |
| `sgUF` | VARCHAR | UF de 2 letras; `NA` marca liderança |
| `txtDescricao` | VARCHAR | categoria da despesa |
| `txtFornecedor` | VARCHAR | fornecedor |
| `txtCNPJCPF` | VARCHAR | documento só com dígitos |
| `vlrLiquido` | DOUBLE | valor debitado (negativo = estorno) |
| `vlrDocumento` | DOUBLE | valor bruto da nota |
| `vlrGlosa` | DOUBLE | valor glosado |
| `mes` / `ano` | TINYINT / SMALLINT | competência |
| `is_estorno` | BOOLEAN | `vlrLiquido < 0` |
| `is_lideranca` | BOOLEAN | linha de liderança/bancada |

Detalhes de limpeza: os CSVs vêm em UTF-8 com BOM e separador `;`; categorias
têm ponto final e espaços irregulares (por isso o prompt orienta `LIKE` com
prefixo); `sgUF = 'NA'` identifica liderança, não apenas `NULL`.

**Janela regimental.** A Câmara aceita comprovantes por até 90 dias, então os
últimos meses de 2026 ainda podem receber lançamentos retroativos. O app marca
com o selo *2026 parcial* toda análise que toca o ano corrente.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind 4 ·
DuckDB-WASM 1.32 · Recharts 3 · Vercel AI SDK 7 + OpenRouter · Zod 4.

O wasm e o worker do DuckDB são servidos de `/public/duckdb` (copiados no
`postinstall`), sem CDN. As fontes são locais, sem Google Fonts em runtime.

## Estrutura

```
app/api/ask/route.ts     LLM -> plano { sql, title, chartType, xKey, yKey }
lib/prompt.ts            schema da base + regras de SQL no system prompt
lib/sql-guard.ts         validação, LIMIT e recusa de DDL/DML
lib/duckdb.ts            boot do DuckDB-WASM, Parquet local, timeout, fila
lib/gold.ts              as 6 perguntas do modo demo
lib/analysis.ts          KPIs e narrativa calculados do resultado real
components/              split-view, chat, cards, gráficos, tabela, drawer
scripts/build_parquet.py CSV oficial -> Parquet + metadados
```

## Limites conhecidos

- A narrativa do modelo é qualitativa; **todo número exibido** é calculado no
  cliente a partir das linhas retornadas, e a frase do modelo é descartada se
  contiver dígitos.
- Resultados são limitados a 5.000 linhas por segurança, o que basta para os
  recortes agregados da CEAP.
- Médias e rankings por deputado excluem lideranças e bancadas; totais gerais não.
- O modo demo cobre exatamente as seis perguntas sugeridas, em PT e EN.

## Licença

Código sob MIT. Os dados são públicos, publicados pela Câmara dos Deputados; esta
é uma visualização independente, sem vínculo com a Casa.
