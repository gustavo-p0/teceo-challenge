[Início](../../CHANGES.md) · [Testes](../measurements/README.md)

# Instrumentação

## Coleta local

Os comandos abaixo partem da raiz do repositório, com Node.js 24.14.1 e curl 8.7.1. Use o [ambiente do piloto](pilot.md). Antes de medir, confira os instrumentos e a equivalência das duas rotas:

```sh
node --test scripts/measure/measure.test.mjs
node scripts/measure/compare.mjs
```

O comparador usa `API` (padrão `http://127.0.0.1:3000`) e lê as [referências funcionais](../../scripts/measure/golden/README.md). Para testar uma única rota, acrescente `product-colors` ou `orders`.

Copie apenas o manifesto para uma **nova execução** e ajuste `run`. Por exemplo, para repetir a coleta HTTP do catálogo:

```sh
dir=docs/measurements/pilot/T012/R002
mkdir "$dir"
sed 's/"run": "R001"/"run": "R002"/' docs/measurements/pilot/T012/R001/manifest.json > "$dir/manifest.json"
node scripts/measure/collect.mjs "$dir"
```

O coletor executa uma chamada por vez. Cada transferência usa um processo curl novo. `ms` mede o `time_total` em milissegundos; `bytes` registra `size_download`. A saída `samples.json` guarda as tentativas, inclusive falhas e tempos excedidos. As chamadas de aquecimento ficam em `warmup`, fora da análise. Em um piloto de uma versão, `pairs` conta séries da referência. Nas comparações, `BASELINE` e `CANDIDATE` indicam as duas URLs locais, e cada par inverte a ordem do anterior. Para recalcular o resultado pareado, rode `node scripts/measure/analyze.mjs "$dir/samples.json"`.

O coletor pareado exige origens diferentes e compara os contratos da rota nas duas APIs antes do aquecimento. Em buscas específicas, use `"search": "specific"` no manifesto para resolver o termo na memória. O curl recebe a URL pela entrada padrão. Qualquer falha interrompe a série e preserva as tentativas em `samples.json` com o par inválido. Confira se a consulta terminou em `pg_stat_activity` antes de abrir outra execução.

## Diagnóstico da API

Compile o backend conforme o [piloto](pilot.md). Para medir outro commit, defina `BACKEND_DIR` com o caminho absoluto do `backend/` compilado numa cópia limpa dessa revisão. O roteiro registra o `HEAD` dessa cópia. Na raiz da cópia que contém os instrumentos, execute uma rota por vez:

```sh
node --env-file=backend/.env scripts/measure/diagnose.mjs '/orders?skip=0&limit=50' --plans
node --env-file=backend/.env scripts/measure/diagnose.mjs '/product-colors?skip=0&limit=10' --plans
```

O roteiro inicializa a aplicação compilada e captura `logQuery` do TypeORM durante uma requisição. O tamanho de `queries` é o total de comandos. A opção `--plans` executa de novo a primeira ocorrência de cada `SELECT` distinto com os parâmetros originais e `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. `index` aponta para o comando, a partir de zero. A saída omite os parâmetros e substitui literais de texto por `?`. O tempo de um plano não representa a página inteira.

## Recursos

Em sessões exclusivas para diagnóstico, registre antes e depois da mesma carga:

```sh
ps -p "$API_PID" -o time=,rss=
docker stats --no-stream --format json teceo-perf-89fea4
docker exec teceo-perf-89fea4 cat /proc/net/dev
```

No macOS, subtraia o tempo de CPU acumulado da API e registre a memória residente (KiB) em cada leitura. No contêiner, registre `CPUPerc` e `MemUsage` como amostras pontuais. Para tráfego, subtraia os contadores de bytes recebidos e enviados em `eth0`, colunas 1 e 9 após os dois-pontos. Inclua apenas o banco do ensaio no contêiner. As amostras pontuais não estimam picos nem atribuem consumo a uma consulta específica.

## Métricas por cenário

Os códigos H01 a H09 identificam as [hipóteses](../decisions/hypotheses.md). As perguntas Q1 a Q7 vêm do [modelo de medição](gqm.md).

Usar o mesmo roteiro para diagnosticar os gargalos e medir a latência, em execuções separadas. Na coleta do p95, desativar os logs detalhados de SQL e as gravações do [Profiler do React][react-profiler], que podem alterar os tempos.

| Pergunta | Ferramenta | O que registrar |
| --- | --- | --- |
| Quanto demora cada chamada à API? (H01–H05) | [`curl --write-out`][curl] | Código HTTP e `time_total` por requisição. Multiplicar os segundos por 1.000 para obter milissegundos. |
| Quantas vezes a API consulta ou altera o banco? (H01–H05) | [Logs do TypeORM][typeorm-logs] | Contar os comandos por finalidade: página, total, relações e atualização. O roteiro de diagnóstico aceita apenas leituras. |
| O cálculo mudou o consumo de recursos? (H03) | [CPU][node-cpu] e [memória residente][node-rss] do Node.js; [`docker stats`][docker-stats] | Comparar o processo da API e o contêiner do banco sob a mesma carga. Medir a variação dos contadores de rede do contêiner entre o início e o fim de cada sessão. |
| A tela pediu uma página nova ou repetiu a anterior? (H05, H07–H09) | [Network do Chrome DevTools][chrome-network] | Após Enter, a cada rolagem e ao voltar à tela, conferir termo, `skip`, `limit`, duração, bytes transferidos e tamanho da resposta descompactada. |
| Quais linhas voltaram a renderizar? (H06) | [Profiler do React DevTools][react-devtools] | Com a busca e a página fixas, marcar um pedido e contar quantas outras instâncias de `OrdersListItem` renderizaram no mesmo clique. |
| Quando a mudança apareceu na tela? (H06–H09) | [Performance do Chrome DevTools][chrome-performance] | Relacionar o clique, a chegada do lote e os quadros exibidos. Inspecionar recálculos de layout, pausas, nós do DOM e memória. |

Se uma página se repetir, os [Devtools do TanStack Query][tanstack-devtools] podem ajudar a conferir o estado da consulta por chave. Essa inspeção é opcional e requer um pacote adicional.

**Marco visual (Q1 e H08).** Fixar o tamanho da janela e a posição inicial da rolagem. Encerrar a medição no primeiro quadro em que todos os cartões ou linhas da área visível exibam os dados do filtro confirmado. Com virtualização, parte do lote pode ficar fora do DOM. No catálogo, o [tempo de exibição do maior elemento (LCP)][lcp] medido pelo [Lighthouse em modo de navegação][lighthouse] pode corresponder ao [banner][banner].

Se a busca não encontrar registros, exigir resposta bem-sucedida da consulta vigente, ausência de resultados anteriores e fim do carregamento. O [indicador global][indicador] sozinho não identifica qual consulta terminou. Se a ação não concluir no prazo, registrar o tempo excedido.

Na automação, use a janela do [piloto](pilot.md), no topo da lista, com imagens externas bloqueadas. Registre o início da navegação, o Enter ou o clique com o relógio do navegador. Na abertura, confira os nomes na ordem da resposta. Na seleção, confira a caixa marcada e a mudança de fundo da linha. Use o próximo `requestAnimationFrame` após um quadro com o estado esperado como aproximação da apresentação. O instante não é uma medição física da tela.

Para T108, use `requestStart` da entrada de rede da consulta do catálogo. Para rolagem, registre os intervalos entre `requestAnimationFrame` no mesmo percurso. Para o retorno, separe o primeiro quadro com cartões da conclusão das requisições de revalidação. Conte renderizações em uma execução separada da cronometragem.

Os roteiros exploratórios do piloto interrompem a execução ao falhar uma verificação. Em T017/R001, a aproximação foi a presença de dez cartões na primeira visita ou 30 no retorno, mais dois quadros, sem conferir os nomes. Nas comparações pareadas, registre cada tentativa, inclusive erro ou expiração, e guarde os resultados anteriores. Confira o conteúdo das linhas ou cartões visíveis dentro do navegador antes de marcar o quadro seguinte.

[Como isolar as consultas e medir as interações](experiment.md)

[banner]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/modules/home/HomePage.tsx#L6-L18
[indicador]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/modules/global/components/GlobalSearch.tsx#L76-L80
[typeorm-logs]: https://v0.typeorm.io/docs/advanced-topics/logging/#logging-options
[curl]: https://curl.se/docs/manpage.html#--write-out
[node-cpu]: https://nodejs.org/docs/latest-v24.x/api/process.html#processcpuusagepreviousvalue
[node-rss]: https://nodejs.org/docs/latest-v24.x/api/process.html#processmemoryusagerss
[docker-stats]: https://docs.docker.com/reference/cli/docker/container/stats/
[react-devtools]: https://pt-br.react.dev/learn/react-developer-tools#browser-extension
[react-profiler]: https://pt-br.react.dev/reference/react/Profiler#measuring-rendering-performance-programmatically
[tanstack-devtools]: https://tanstack.com/query/v5/docs/framework/react/devtools#install-and-import-the-devtools
[chrome-network]: https://developer.chrome.com/docs/devtools/network/reference
[chrome-performance]: https://developer.chrome.com/docs/devtools/performance/reference
[lighthouse]: https://github.com/GoogleChrome/lighthouse/blob/main/docs/user-flows.md#the-three-modes-navigation-timespan-snapshot
[lcp]: https://web.dev/articles/lcp#what-is-lcp
