[Início](../../CHANGES.md) · [Testes](../measurements/README.md)

# Piloto

O piloto usa a [versão original](../diagnosis/backend.md) para calibrar o [experimento](experiment.md). As amostras desta etapa ficam fora da comparação entre versões.

## Ambiente

| Componente | Configuração observada |
| --- | --- |
| Máquina | Apple M4, 10 núcleos, 16 GiB, macOS 27.2.1 (arm64) |
| Docker | Cliente e servidor 29.9.3, Compose 5.7.1; 4 CPUs, 6.210.510.848 bytes de memória disponíveis para a máquina virtual |
| Execução | Node.js 24.14.1, Yarn 1.22.22 |
| API | NestJS 11.1.6, TypeORM 0.3.26, pg 8.16.3, TypeScript 5.9.2 |
| Interface | React 19.1.1, TanStack Query 5.90.2, Vite 7.1.6, TypeScript 5.8.3 |
| Navegador | Chromium 160.0.8195.19 em modo headless, Playwright 1.66.0, janela de 1.280 × 800 pixels |

Execute `yarn install --frozen-lockfile` primeiro em `backend/` e depois em `frontend/`. Nesta máquina, duas instalações simultâneas falharam na extração do TypeScript no cache compartilhado. Em sequência, ambas terminaram com os arquivos de dependências originais.

## Restauração

Use uma instância vazia. Baixe o [dump do desafio](../../README.md#configurando-o-banco-de-dados) e defina `DUMP` com o caminho absoluto do arquivo. Confira o [SHA-256 de referência](experiment.md) antes de prosseguir. O arquivo é montado somente para leitura.

```sh
shasum -a 256 "$DUMP"
docker run -d --name teceo-perf-89fea4 --shm-size=1g \
  -p 127.0.0.1:55432:5432 \
  -e POSTGRES_DB=teceo -e POSTGRES_USER=teceo -e POSTGRES_PASSWORD=teceo \
  --mount "type=bind,source=$DUMP,target=/base.dump,readonly" postgres:17.5-alpine
```

Quando `docker exec teceo-perf-89fea4 pg_isready -U teceo` indicar que o banco aceita conexões, restaure o arquivo e atualize as estatísticas:

```sh
docker exec teceo-perf-89fea4 pg_restore --exit-on-error --no-owner \
  --no-privileges --jobs=3 --verbose -U teceo -d teceo /base.dump
docker exec teceo-perf-89fea4 psql -X -v ON_ERROR_STOP=1 -U teceo -d teceo -c 'ANALYZE'
```

O arquivo foi gerado pelo `pg_dump` 17.5 no formato `CUSTOM`. A imagem usada no piloto tem digest `sha256:6567bca8d7bc8c82c5922425a0baee57be8402df92bae5eacad5f01ae9544daa`.

## Base restaurada

O [inventário T011/R001](../measurements/pilot/T011/R001/inventory.json) encontrou 6.998.638 produtos-cor, 41.991.828 SKUs e 1.000.000 de pedidos com 3.001.669 itens. A tabela `skus` tem um índice único que começa por `product_color_id`. A tabela `order_items` tem apenas o índice da chave primária, em `id`. Para saber o custo de localizar os itens por `order_id`, é preciso observar o plano da consulta.

Para repetir a contagem, execute na raiz do projeto:

```sh
docker exec -i teceo-perf-89fea4 psql -XAt -v ON_ERROR_STOP=1 -U teceo -d teceo \
  < docs/measurements/pilot/T011/R001/inventory.sql
```

## Aplicações

Em `backend/`, copie `.env.example` para `.env` e ajuste `DB_HOST=127.0.0.1` e `DB_PORT=55432`. Execute `yarn build` e `node backend/dist/src/main.js`. Em outro terminal, em `frontend/`, execute `yarn build` e `yarn preview --host 127.0.0.1 --port 4173 --strictPort`.

Na verificação inicial, o Chromium abriu `http://127.0.0.1:4173/` e `/orders` com recursos externos bloqueados. As duas chamadas à API local retornaram HTTP 200. A interface exibiu dez cartões e 50 linhas, e o primeiro nome em cada lista coincidiu com o da respectiva resposta.

## Primeira página do catálogo · T012/R001

As [12 chamadas sem filtro](../measurements/pilot/T012/R001/samples.json) levaram de 25,58 a 31,93 segundos, sem falhas. Com 12 observações, o [p95](../measurements/pilot/T012/R001/analysis.json) é o maior tempo da amostra.

Na [execução de diagnóstico](../measurements/pilot/T012/R001/queries.json), a API emitiu 23 comandos. O custo se concentrou em dois deles:

| Comando (índice em `queries`) | Tempo no `EXPLAIN ANALYZE` | Trabalho observado |
| --- | ---: | --- |
| Selecionar os IDs (0) | 4.383,915 ms | Leitura paralela de produtos e produtos-cor; 154.135 blocos temporários escritos. |
| Carregar os dez registros (1) | 0,573 ms | Busca pelos IDs da página. |
| Contar todos os resultados (2) | 21.312,661 ms | `COUNT(DISTINCT id)` percorreu 6.998.638 entradas pelo índice primário de `product_colors`. |
| Buscar a primeira cor (3) | 0,158 ms | Uma das dez consultas de cor. |
| Buscar os primeiros preços (13) | 0,128 ms | Uma das dez consultas de preço, com seis SKUs. |

Os planos foram executados à parte da medição HTTP. Os dois últimos tempos representam uma consulta de cada tipo. Eliminar as 20 consultas adicionais pode poupar trabalho, mas o piloto indica que o custo de contar resultados merece um teste separado.

## Primeira página de pedidos · T013/R001

As [12 requisições](../measurements/pilot/T013/R001/samples.json) levaram de 3,96 a 4,82 segundos, [sem falhas](../measurements/pilot/T013/R001/analysis.json). A API fez [53 consultas](../measurements/pilot/T013/R001/queries.json): duas para recuperar a página, uma para contar os pedidos e 50 para buscar itens.

O plano da contagem percorreu um milhão de pedidos em 922,336 ms. A primeira consulta de itens levou 63,184 ms e retornou dois itens. O banco fez uma varredura sequencial paralela em `order_items`, com 1.000.556 linhas descartadas em média por execução do nó (`Actual Loops: 3`). É a primeira das 50 buscas. O [inventário](../measurements/pilot/T011/R001/inventory.json) e o plano justificam comparar a busca individual e a busca em lote com e sem índice em `order_id`.

## Buscas · T014/R001

O [teste com sete filtros](../measurements/pilot/T014/R001/samples.json) contou os registros da tabela pesquisada e os resultados da rota. O código do primeiro produto encontrou dois produtos e 11 produtos-cor. A busca por `0` encontrou 937.118 produtos e 3.279.066 produtos-cor. Em pedidos, o e-mail do primeiro cliente encontrou dez clientes e 12 pedidos; `ana`, 11.710 clientes e 11.776 pedidos; `@`, um milhão de cada. O termo de controle não encontrou registros em nenhuma das telas.

## Seleção e rolagem · T015 e T016

No [teste de seleção](../measurements/pilot/T015/R001/samples.json), o navegador executou dez cliques programáticos na primeira linha, alternando a seleção. Cada volume usou um contexto novo e respostas simuladas. Em um clique extra, contei 150, 450 e 900 formatações de moeda com 50, 150 e 300 pedidos. A [linha original](https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/modules/orders/components/OrdersListItem.tsx#L61-L72) formata três valores. A contagem indica que todas as linhas voltaram a renderizar.

Na [rolagem com respostas simuladas](../measurements/pilot/T016/R001/samples.json), o navegador avançou a 1.800 pixels por segundo até o fim da lista. Considerei pausa um intervalo de pelo menos 50 ms entre quadros.

| Lista | p95 entre quadros | Pausas | Tempo em pausas | Maior intervalo | Elementos no DOM |
| --- | ---: | ---: | ---: | ---: | ---: |
| 10 cartões | 16,7 ms | 0 | 0 ms | 16,8 ms | 153 |
| 30 cartões | 16,8 ms | 0 | 0 ms | 16,8 ms | 373 |
| 60 cartões | 16,7 ms | 0 | 0 ms | 16,8 ms | 703 |
| 50 pedidos | 16,7 ms | 0 | 0 ms | 33,4 ms | 1.560 |
| 150 pedidos | 16,8 ms | 4 | 300 ms | 100 ms | 4.560 |
| 300 pedidos | 16,8 ms | 10 | 1.083,2 ms | 150,1 ms | 9.060 |

O p95 quase não variou, mesmo com mais de um segundo em pausas na lista de 300 pedidos. Os percursos têm extensões diferentes. Para avaliar uma mudança na tabela, repita o mesmo percurso com o mesmo volume. Na grade, nenhum percurso apresentou pausas.

## Retorno ao catálogo · T017/R001

Na [visita com a API real](../measurements/pilot/T017/R001/samples.json), os dez cartões apareceram em 30,12 s. Após três páginas e uma visita a pedidos, os 30 cartões reapareceram em 60,5 ms, antes da primeira resposta de revalidação. As três requisições repetidas transferiram 18.389 bytes de corpo e terminaram em 82,72 s. Voltar depois de confirmar outro termo em pedidos iniciou uma nova busca com esse termo, sem os cartões anteriores. O ensaio não mede quanto tempo um preço antigo poderia ficar visível.

## Alteração de status · T018/R001

As [cinco tentativas por cenário](../measurements/pilot/T018/R001/samples.json) retornaram HTTP 200. A mediana da rota individual foi 3,57 ms. Na rota em lote, as medianas foram 2,67 ms, 7,12 ms, 28,33 ms e 49,23 ms para 1, 10, 50 e 100 pedidos. Uma chamada separada por cenário confirmou um `UPDATE` por ID. O roteiro conferiu os 101 pedidos de controle e restaurou o estado a cada tentativa. Alguns pedidos já estavam no estado solicitado.

## Como repetir

Siga as [instruções de coleta e diagnóstico](instrumentation.md) para T012 e T013. Para os demais testes, instale o [navegador de teste](../../scripts/measure/golden/README.md) e execute, um por vez, na raiz do projeto. O último comando grava na **base descartável** do piloto.

```sh
node --env-file=backend/.env scripts/measure/search.mjs
node scripts/measure/browser.mjs clicks
node scripts/measure/browser.mjs scroll
node scripts/measure/cache.mjs
node --env-file=backend/.env scripts/measure/status.mjs
```

## Variabilidade

A primeira tentativa foi a mais lenta nas duas rotas e nos três volumes de seleção. Para dimensionar o aquecimento, comparei o coeficiente de variação (desvio padrão amostral dividido pela média) da série inteira com o das tentativas seguintes. As primeiras tentativas continuam nas amostras do piloto.

| Cenário | Mediana (ms) | Variação total | Sem a primeira |
| --- | ---: | ---: | ---: |
| [Catálogo](../measurements/pilot/T012/R001/samples.json) | 27.846,28 | 6,33% | 4,50% |
| [Pedidos](../measurements/pilot/T013/R001/samples.json) | 4.008,55 | 5,87% | 0,94% |
| [Seleção em 50 linhas](../measurements/pilot/T015/R001/samples.json) | 33,40 | 24,60% | 14,69% |
| Seleção em 150 linhas | 83,50 | 12,67% | 6,55% |
| Seleção em 300 linhas | 150,00 | 10,19% | 0,16% |

Uma execução por filtro ou percurso não estima variabilidade entre sessões. As séries curtas também não dão precisão suficiente para concluir sobre o p95 populacional.
