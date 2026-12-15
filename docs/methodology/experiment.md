[Início](../../CHANGES.md) · [Testes](../measurements/README.md)

# Protocolo de comparação

[Ambiente e restauração do piloto](pilot.md)

Os códigos H01 a H09 identificam as [hipóteses](../decisions/hypotheses.md). As perguntas Q1 a Q7 vêm do [modelo de medição](gqm.md).

1. **Reproduzir a carga.** Versionar o roteiro com o ambiente, as versões das ferramentas, o modo de execução, os filtros, as ações, os volumes e o estado dos caches. Usar uma sessão por vez e o mesmo [dump do desafio][dump] (SHA-256: `450abc86be0c795639846b9c542e93656113145bc6971517c385ec0ef9a531ab`).
2. **Medir a referência.** Na versão `0a36d30`, pedir a primeira página sem filtro: `GET /product-colors?skip=0&limit=10` e `GET /orders?skip=0&limit=50`. Registrar por rota a sequência de IDs, os valores, o `count`, a duração e as falhas. Contar os comandos SQL em execução separada.
3. **Calibrar a comparação.** Usar o piloto para definir o aquecimento e dimensionar a amostra. Antes de testar as versões candidatas, registrar o número de sessões, a precisão exigida, o cenário principal e a métrica de interesse. Fixar o tempo máximo por ação e as tolerâncias a regressões em cada cenário, inclusive para as taxas de falha e de tempo excedido.
4. **Isolar cada mudança.** Repetir o roteiro em pares de sessões, uma por versão, alternando a ordem a cada par. Calcular o p95 dos sucessos por tela, rota, tamanho de lote e tipo de busca. Registrar [falhas e tempos excedidos][sre-sinais] separadamente, com o total de tentativas.
5. **Medir o conjunto.** Comparar a versão final diretamente com `0a36d30` em cada tela. Por exemplo, se o p95 passar de 100 para 94 ms e depois para 88 ms, nenhuma etapa isolada atingirá a meta, mas a redução observada no conjunto será de 12%.

## Cenários principais

A [referência funcional](../../scripts/measure/golden/README.md) fixa os termos, a ordenação e os dados de controle. O [piloto](pilot.md) motivou os seguintes recortes. Cada linha é uma comparação distinta; uma hipótese pode ficar sem teste se faltar uma condição de negócio ou evidência de custo.

Em pedidos, A é o serviço original; B busca os itens em lote e calcula os valores na API; C transfere o cálculo para o banco.

| Teste | Hipótese | Cenário |
| --- | --- | --- |
| T101 | H01 | Primeiros dez produtos-cor, sem filtro. R001 isola o custo da contagem exata; R002 usa essa contagem nas duas versões para isolar o carregamento de cores e preços. |
| T102 | H02 | Primeiros 50 pedidos, sem filtro nem índice novo. Comparar A e B. |
| T111 | Controle de acesso | Mesmos 50 pedidos. Comparar A e B com e sem índice em `order_items.order_id`. |
| T103 | H03 | Comparar B e C sem trocar o índice ou a página. Só aceitar valores idênticos. |
| T110 | Controle de paginação | Nos dois limites de página, verificar 0, 1, `L−1`, `L`, `L+1` e `2L` registros. |
| T106 | H06 | Alternar a primeira caixa de seleção com 300 linhas carregadas. Conferir também 50 e 150. |
| T107 | H07 | Percorrer 300 pedidos a 1.800 px/s, com páginas simuladas de 50. A grade não apresentou pausas no piloto. |
| T108 | H08 | Primeira página do catálogo. Só retirar campos após validar consumidores e contrato. |
| T105 | H05 | Código do primeiro produto e e-mail do primeiro cliente, por rota. Conferir também termo curto e ausência de resultados. |
| T104 | H04 | Lote de 100 pedidos. Conferir também 1, 10, 50 e a rota individual. Depende das regras de gravação. |
| T109 | H09 | Reabrir o catálogo com três páginas, mesma chave e preço alterado. Depende da tolerância à desatualização. |
| T202 e T203 | Conjunto | Abrir cada tela sem filtro em contexto novo, com API real. Comparar a integração diretamente com `0a36d30`. |

## Métricas de decisão

Para T101–T105 e T111, comparar o p95 HTTP das tentativas bem-sucedidas por cenário. Para T106, usar o p95 do clique à seleção visível. Para T108, medir do envio ao quadro com os cartões; para T109, do retorno à exibição. Para T202 e T203, usar navegação até o quadro com os dados visíveis (Q1) e relatar a API separadamente (Q2).

Em T110, exigir exatamente uma requisição a menos por lista não vazia e nenhuma adicional na vazia, com os mesmos itens. Em T101 e T102, verificar separadamente se desaparecem os comandos por registro. Em T106, exigir menos formatações de moeda **no total dos mesmos dez cliques**, em diagnóstico separado. Esses resultados demonstram economia de trabalho, mesmo quando não há evidência de ganho de tempo.

Em T107, a métrica principal é a duração acumulada dos intervalos de pelo menos 50 ms por percurso. Calcular `100 × (mediana original − mediana candidata) / mediana original`. Exigir redução superior a 10% sem aumento superior a 10% na mediana da contagem de pausas nem no pior intervalo de todos os percursos. Se a referência for zero, não há redução percentual definida e qualquer aumento é regressão. Comparar também o p95 entre quadros, o DOM, a memória e o alcance da última linha. Tratar esse resultado como descritivo.

## Aquecimento

O [piloto](pilot.md#variabilidade) mostrou queda da variação após a primeira tentativa. Em cada sessão de API, fazer uma chamada de aquecimento na própria rota. Em seleção, excluir o primeiro clique de cada sessão. Para a abertura integrada, aquecer a API uma vez e abrir cada visita em um contexto novo. Preservar os aquecimentos em separado. Falha no aquecimento invalida a sessão para recomendação.

## Amostra

Para latência, fixar **dez pares** por cenário. Para API e abertura, duas observações medidas por versão em cada par. Para seleção, nove cliques após o aquecimento em cada contexto. Usar um percurso por sessão em rolagem. Cada sessão HTTP começa com um novo processo curl por chamada e cada sessão visual com um contexto de navegador novo.

Com 20 tempos, o p95 ocupa a posição 19 e não coincide com o máximo, como ocorreu no piloto de 12 chamadas. A 27,85 s por chamada de referência do catálogo, as 30 chamadas com aquecimento exigem cerca de 14 minutos nessa versão. É um compromisso de custo, não uma garantia de precisão. Dez pares dão pouca informação sobre eventos raros. O banco compartilhado pode correlacionar sessões sucessivas; o intervalo é condicional ao ambiente local.

## Precisão

Para comparar a meta de latência **na amostra**, exigir os dez pares completos, pelo menos 20 sucessos por versão e intervalo de 95% com **largura máxima de 10 pontos percentuais** na redução. Usar as [10 mil reamostragens de pares](statistics.md) com semente 8954. Além da precisão da redução, verificar em cada versão se a retirada de qualquer par desloca o respectivo p95 em mais de 10%. Em caso positivo, o resultado é inconclusivo. Não aumentar a amostra após observar a candidata.

Com dez pares, a conclusão sobre o p95 populacional fica **inconclusiva**, mesmo com um intervalo estreito. O intervalo descreve a variação das reamostragens locais. A [limitação na cauda](statistics.md) impede usar esses resultados para rejeitar a hipótese nula na população.

## Regressões e prazos

Prazos por tentativa: 90 s para HTTP de leitura, 30 s para gravação e rolagem, 5 s para seleção e 120 s para abertura. Preservar a contagem de todos os erros e tempos excedidos. Exigir zero falhas, expirações e divergências funcionais para recomendar a candidata. Aceitar, no máximo, aumento observado de 10% no p95 de cada cenário de controle. Uma economia isolada de recursos só justifica integração se a verificação funcional passar, o recurso melhorar e a comparação não violar essas tolerâncias. Uma redução inconclusiva não autoriza alegar ganho de latência.

## Estado entre versões

Usar o [mesmo banco](pilot.md), sem limpeza de cache do sistema ou do PostgreSQL. Manter um servidor compilado por versão e nenhuma carga concorrente. Em T111, registrar a presença do índice antes de cada rodada e restaurar o esquema após o teste. Restaurar e conferir o estado dos pedidos fora do cronômetro. Na interface, bloquear imagens externas nas duas versões, fixar a janela em 1.280 × 800 e usar dados simulados apenas nos controles de seleção, rolagem e paginação. Em T109, manter o contexto durante o retorno.

## Ordem

Nos pares ímpares, executar referência e depois candidata; nos pares pares, inverter. A ordem é `AB, BA, AB, BA, AB, BA, AB, BA, AB, BA`, com a letra A representando a referência específica do teste. Uma sessão termina antes da próxima. Capturar SQL e planos fora das séries. Registrar versão, parâmetros, ordem, aquecimento e amostras em [execuções numeradas](../measurements/README.md).

## Como isolar o custo das consultas

Nas consultas de leitura capturadas pelo TypeORM, executar [`EXPLAIN (ANALYZE, BUFFERS)`][pg-explain] com os mesmos parâmetros, fora da coleta de latência. Comparar as linhas estimadas e efetivas, as repetições, os filtros e os blocos lidos ou encontrados em cache. No catálogo, verificar se a consulta de preços se restringe aos IDs da página.

Em pedidos, comparar três versões com os mesmos IDs:

| Versão | Busca dos itens | Cálculo | Comparação |
| --- | --- | --- | --- |
| A · original | Uma consulta por pedido | API | Referência |
| B · em lote | Uma consulta para os pedidos da página | API | A → B mede a busca em lote (H02) |
| C · agregada | Uma consulta para os mesmos pedidos | Banco | B → C mede o efeito da agregação, inclusive no volume transferido (H03) |

A [consulta original de itens][itens] não fixa a ordem de leitura. Já em A → B, comparar o JSON de cada pedido e repetir o [cálculo das médias][totais] com os mesmos itens em ordens diferentes. Se os valores divergirem, somar os itens na mesma sequência nas duas versões e verificar se a diferença persiste.

Se faltar um índice em `order_items.order_id` e o plano indicar uma leitura cara, repetir A e B com e sem o índice. Isso permite distinguir o efeito do índice do efeito de reduzir o número de consultas.

Nas buscas (H05), registrar tanto os produtos ou clientes que correspondem ao termo quanto os produtos-cor ou pedidos retornados. Um cliente com 50 pedidos e 50 clientes com um pedido geram o mesmo `count`. Incluir termos curtos: sem [trigramas extraíveis][pg-trgm], o banco pode percorrer o índice inteiro. Documentar como aplicar e remover os índices, pois a [API não executa migrações ao iniciar][migracoes].

## Como medir as interações

- **Status (H04):** comparar lotes de 1, 10, 50 e 100 pedidos. Medir a rota individual à parte. Cronometrar do envio até a resposta da API. Em uma base descartável, repetir os mesmos IDs e transições de status. Restaurar e conferir o estado inicial fora da medição.
- **Seleção (H06):** repetir a mesma sequência de cliques com o mesmo número de linhas carregadas. Conferir quantas linhas foram renderizadas e quais IDs a ação seguinte enviou.
- **Rolagem (H07):** fixar janela, velocidade, percurso e duração mínima para contar uma [pausa entre quadros][quadros]. Contar requisições com a tela cheia e parada, depois durante a rolagem. O [marcador de fim da lista][rolagem] sempre visível pode disparar novas cargas. Em 100 intervalos, trocar quatro pausas de 300 ms por uma de 2 s mantém o p95 em 16 ms se os demais intervalos durarem 16 ms. A frequência cai, mas a duração acumulada sobe de 1,2 s para 2 s.
- **Resposta (H08):** comparar os bytes do JSON recebido. A [grade][grade] usa o ID que o [cartão][cartao] dispensa. O [conversor de pedidos][linha] lê `code`, que a [API já omite][resposta-pedido]. Removê-lo do tipo não reduz a resposta.
- **Retorno ao catálogo (H09):** manter o mesmo backend e comparar o padrão (`staleTime: 0`) com um prazo definido antes da coleta. Medir a primeira visita com o cache vazio. Carregar três páginas, abrir pedidos e voltar sem mudar a busca. Repetir dentro e fora do prazo. Em outro percurso, confirmar um termo diferente em pedidos antes de voltar. Registrar a chave ativa e contar as chamadas até o fim da revalidação, mesmo que os cartões já estejam visíveis.

[Instrumentação](instrumentation.md) · [Critérios de decisão](statistics.md) · [Equivalência](../quality/equivalence.md)

[dump]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/README.md#L31-L47
[itens]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/backend/src/modules/orders/orders.service.ts#L37-L46
[migracoes]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/backend/src/app.module.ts#L33-L43
[totais]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/backend/src/modules/orders/orders.service.ts#L48-L85
[resposta-pedido]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/backend/src/modules/orders/orders.service.ts#L76-L85
[rolagem]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/hooks/useInfiniteScroll.ts#L16-L26
[grade]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/modules/home/components/HomeProductColorList.tsx#L29-L41
[cartao]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/modules/home/interfaces/product-color.dto.ts#L31-L38
[linha]: https://github.com/teceo-co/teceo-challenge/blob/0a36d304fd90deb65a8c2a20d51f455e6363a54a/frontend/src/modules/orders/interfaces/order.dto.ts#L22-L35
[pg-explain]: https://www.postgresql.org/docs/17/using-explain.html#USING-EXPLAIN-ANALYZE
[pg-trgm]: https://www.postgresql.org/docs/17/pgtrgm.html#PGTRGM-INDEX
[quadros]: https://developer.chrome.com/docs/devtools/performance/reference#frames
[sre-sinais]: https://sre.google/sre-book/monitoring-distributed-systems/#xref_monitoring_golden-signals
