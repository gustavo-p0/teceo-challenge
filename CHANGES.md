# Contextualização

![Resultados: catálogo de 11,41 s para 0,09 s; pedidos de 53 para 4 comandos SQL; ação em massa de 300 UPDATE para 1; tabela de pedidos de 9.060 para 872 nós.](docs/images/resultados.svg)

Na versão original (`0a36d30`), o catálogo busca dez produtos-cor e faz **20 consultas adicionais** ao banco. A lista de pedidos busca 50 pedidos e faz **mais 50**. É o problema N+1: o custo cresce com o tamanho da página, não com o que a pessoa pediu.

![Catálogo (/): 10 produtos-cor × 2 consultas (cor e preços) = 20. Pedidos (/orders): 50 pedidos × 1 consulta de itens = 50.](docs/images/consultas-por-pagina.svg)

O desafio pede reduzir a espera nas duas telas. O tempo da API explica parte dela; a interface ainda precisa renderizar os resultados e responder a cliques e rolagem.

<details>
<summary>Carregamento de um lote · visão dinâmica C4</summary>

```mermaid
sequenceDiagram
    autonumber
    actor U as Pessoa
    participant F as Interface
    participant A as API
    participant B as PostgreSQL
    U->>F: abre a tela, busca ou rola
    F->>A: pede um lote com os filtros
    alt Antes: uma consulta por item
        A->>B: busca o lote e o total
        loop para cada produto-cor ou pedido
            A->>B: cor, preço ou itens
        end
    else Depois: consultas em lote
        A->>B: página e total, em paralelo
        A->>B: cores, preços ou itens da página
    end
    A-->>F: lote com os dados calculados
    F-->>U: cartões ou linhas
```

</details>

# O que mudou

Cada linha traz o código da medição que a sustenta. A seção [Como as medições foram feitas](#como-as-medições-foram-feitas) explica o código e cada arquivo.

| Frente | Antes | Depois | Medição |
| --- | --- | --- | --- |
| Catálogo · comandos | 23 | 4 | `T101/R002` |
| Catálogo · tempo | 11,41 s | 0,09 s | `T101/R003` |
| Pedidos · comandos | 53 | 4 | `T102/R001` |
| Pedidos · tempo, com os índices | 329 ms (mediana) | 299 ms (mediana) | `T112/R001` |
| Ação em massa | 300 `UPDATE` · 93–185 ms | 1 `UPDATE` · 10–28 ms | `T104/R001` |
| Seleção, 300 linhas | 900 formatações · 83,4 ms | 0 formatações · 33,3 ms | `T106/R001` |
| Tabela de pedidos, 300 linhas | 9.060 nós · pior intervalo 33,4 ms | 872 nós · pior intervalo 16,8 ms | `T107/R001` |
| Fim da lista | 1 requisição vazia | 0 | `T110/R001` |

## Catálogo

O `getManyAndCount` do TypeORM fazia `COUNT(DISTINCT id)` e ordenava 7 milhões de linhas para devolver dez. A nova consulta percorre `products` pelo índice `(name, id)`, busca os produtos-cor de cada produto pelo índice `(product_id, id)` e para após os IDs da página. O total continua exato, agora com `COUNT(*)`; o JOIN só entra quando há filtro. A base tem 6.998.638 produtos-cor e o `COUNT(*)` ainda a percorre, por isso a resposta é 0,09 s e não menos.

Eliminar o N+1 sozinho não reduziu o tempo: em `T101/R002`, as duas versões ficaram perto de 25 s, com a contagem exata mantida nas duas. O ganho de tempo veio da consulta nova, medido em `T101/R003`.

## Pedidos

A busca em lote preserva os totais, as médias e a diferença entre preço ausente e zero. Cada página passa de 53 para 4 comandos.

O tempo não é o ganho principal aqui. Sem o índice em `order_items.order_id`, o p95 caiu de 6,71 s para 1,07 s (`T102/R001`), mas o protocolo classifica essa latência como inconclusiva. Com o índice na base das duas versões, a mediana é 329 ms no original e 299 ms na candidata (`T112/R001`, dez pares). Cerca de 450 ms de cada resposta vêm do `COUNT(DISTINCT)` sobre 1 milhão de pedidos, que as duas versões mantêm. A busca de itens leva menos de 1 ms por página, em lote ou por pedido. O ganho está nos **49 comandos** a menos por página, não no relógio. A migração `backend/migrations/20261214000000-performance-indexes.js` cria os três índices e roda com `yarn migrate`.

## Interface

A seleção passou a ter identidade estável e um `Intl.NumberFormat` por módulo. Com 300 linhas, as formatações por clique caíram de 900 para 0 e a mediana do clique, de 83,4 para 33,3 ms. A tabela renderiza só as linhas próximas da janela, com `@tanstack/react-virtual`: 9.060 → 872 nós e pior intervalo de 33,4 → 16,8 ms. A lista deixa de pedir a página vazia depois do último lote.

# Qualidade

**Equivalência.** A execução `T201/R001` reproduziu os hashes dos IDs e do JSON completo da referência funcional nos **11 cenários** e registrou os **7 testes de backend** passando. Os testes de navegador cobrem paginação, seleção, rolagem e formatação de moeda. O contrato de `skip`, `limit`, `count` e ordem foi preservado.

**Limites.**

- **Paginação.** O contrato `skip`/`limit` e o `useInfiniteQuery` dependem do `count`; por isso o offset foi mantido. Cursor (keyset) evitaria percorrer páginas profundas e permitiria dispensar o `COUNT(*)` exato, mas muda o contrato e não era o gargalo medido. Fica registrado para quando o uso exigir páginas profundas.
- **Negócio.** A concorrência e o sucesso parcial da ação em massa e o `staleTime` do catálogo dependem de regra de negócio. O preço no item também não foi congelado.
- **Escopo.** Índices `pg_trgm` para busca textual, redução do payload e virtualização da grade do catálogo ficaram de fora: os dois primeiros mudam infraestrutura ou contrato, e a grade não era o gargalo medido.
- **Estatística.** Dez pares descrevem este ambiente, não a população. As demais medições são descritivas (três chamadas ou uma sessão por volume).

## Como as medições foram feitas

**Ambiente.** Um PostgreSQL local com 41,9 milhões de SKUs, 7 milhões de produtos-cor, 1 milhão de pedidos e 3 milhões de itens. A versão original (`0a36d30`) e a candidata rodam em portas diferentes, contra a mesma base, sem carga concorrente e sem limpar cache entre chamadas.

**Três tipos de medição.**

1. **API (tempo).** Chama a mesma rota nas duas versões e registra os milissegundos. Em `T101/R002`, `T102/R001` e `T112/R001` são dez pares, com um aquecimento e duas tentativas por versão, em ordem alternada. `T112/R001` repete o desenho com dez pares; `T101/R003` é descritiva, com três chamadas por versão.
2. **Comandos SQL.** Captura o SQL emitido por uma chamada e conta os comandos. Não depende da máquina.
3. **Navegador.** Um roteiro Playwright intercepta a rede com respostas simuladas e usa o código real da interface. Mede formatações, nós no DOM, intervalos entre quadros e requisições. Não mede a tela física.

**Cada execução é uma pasta** `docs/measurements/experiments/T<teste>/R<rodada>/`, com estes arquivos:

| Arquivo | O que contém |
| --- | --- |
| `manifest.json` | A ficha: o que foi comparado (`baseline`, `candidate`), a rota, o número de pares, o aquecimento, o cache, o instrumento e as limitações. |
| `samples.json` | Os tempos brutos, em ms, de cada chamada, com status HTTP e bytes. |
| `analysis.json` | O p95 de cada versão, erros, timeouts, a redução percentual e o intervalo dessa redução, com semente fixa. |
| `baseline-queries.json`, `candidate-queries.json` | O SQL de uma chamada em cada versão; o total de comandos é o tamanho da lista. |
| `baseline-clicks.json`, `candidate-clicks.json` | Por volume de linhas: tempo de cada clique e formatações de moeda criadas. |
| `baseline-scroll.json`, `candidate-scroll.json` | Por volume: nós no DOM, intervalos entre quadros durante a rolagem e requisições. |
| `baseline-requests.txt`, `candidate-requests.txt` | Quais páginas a lista pediu para cada tamanho de resultado. |
| `compare.txt`, `tests.txt` | A comparação de equivalência (um cenário por linha) e a saída dos testes de backend. |

**Códigos usados neste arquivo.**

| Código | O que mede |
| --- | --- |
| `T101/R002` | Catálogo: comandos e tempo da primeira versão em lote (dez pares) |
| `T101/R003` | Catálogo: tempo da versão final |
| `T102/R001` | Pedidos: comandos e tempo do lote de itens (dez pares) |
| `T104/R001` | Ação em massa: `UPDATE` por pedido contra um único `UPDATE` |
| `T106/R001` | Seleção: formatações e tempo do clique |
| `T107/R001` | Tabela de pedidos: nós e intervalos durante a rolagem |
| `T110/R001` | Fim da lista: requisições por tamanho de resultado |
| `T112/R001` | Pedidos: tempo das duas versões com os índices (dez pares) |
| `T201/R001` | Equivalência com o original e testes de backend |
| `pilot/T011/R001` | Inventário da base: linhas por tabela e índices |

**Como repetir.** Os scripts estão em `scripts/measure/`:

```sh
# Equivalência: compara a API em API= com a referência funcional (golden)
API=http://127.0.0.1:3005 node scripts/measure/compare.mjs product-colors orders
yarn --cwd backend test:e2e --runInBand

# Interface, com a interface compilada em execução
npm install --prefix scripts/measure --no-save playwright@1.66.0
scripts/measure/node_modules/.bin/playwright install chromium
node scripts/measure/browser.mjs clicks   # ou: scroll, selection, prices, pagination
```

`scripts/measure/golden/` guarda a referência funcional: para cada rota (`product-colors.json`, `orders.json`), os SHA-256 dos IDs e do JSON completo das duas primeiras páginas e de buscas por filtro, gerados na versão original. `compare.mjs` refaz as chamadas na API indicada e exige os mesmos hashes.
