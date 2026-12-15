# Referência funcional

Use a [base do piloto](../../../docs/methodology/pilot.md) e a API no commit `0a36d304fd90deb65a8c2a20d51f455e6363a54a`. Os dois endpoints recebem `skip` e `limit`. Considere a primeira página (`skip=0`), a segunda (`skip=limit`) e uma busca sem correspondência. Preserve a ordem recebida.

| Rota | Limite | Filtro | Termos: amplo, específico, ausente |
| --- | ---: | --- | --- |
| `/product-colors` | 10 | `productCodeOrName` | `0`, código do primeiro produto, `zz-no-match-89fea4` |
| `/orders` | 50 | `customerNameOrEmail` | `@`, `ana`, `zz-no-match-89fea4` |

Para pesquisar por e-mail, use o do primeiro cliente retornado, apenas em memória. Para status, selecione os primeiros 100 pedidos por ID crescente. Reserve o 101º como controle. No banco descartável, salve e restaure `status` e `updated_at` desses pedidos fora do cronômetro. Nunca publique as respostas brutas.

## Respostas da API

[Catálogo](product-colors.json) e [pedidos](orders.json) registram os tipos observados, as duas primeiras páginas e os filtros da tabela, inclusive o e-mail do primeiro cliente. Cada consulta tem um SHA-256 dos IDs na ordem recebida e outro do JSON completo, com as chaves dos objetos ordenadas e as listas intactas. `observedTypes` descreve a amostra, não todos os valores possíveis do contrato.

## Ordem da soma · T003/R002

Na base restaurada, duas leituras da primeira página devolveram os mesmos valores. Nos primeiros 100 pedidos, os 302 itens em ordem física (`ORDER BY i.ctid` nesta restauração) reproduziram todos os totais e médias da API. Inverter os itens dentro de cada pedido alterou a soma em ponto flutuante de 19 pedidos. Em três, mudou pelo menos uma média arredondada. A ordem física pode mudar entre restaurações.

Para repetir, use a [consulta de itens](items.sql). Some `price * quantity` em JavaScript nas duas ordens e compare `Number((total / divisor).toFixed(2))` para a quantidade de peças e o número de produtos-cor distintos. Com divisor zero, use zero.

## Interface com respostas simuladas

Na raiz do repositório, com a [interface compilada](../../../docs/methodology/pilot.md) em execução, instale o navegador para os testes:

```sh
npm install --prefix scripts/measure --no-save playwright@1.66.0
scripts/measure/node_modules/.bin/playwright install chromium
node scripts/measure/browser.mjs original
node scripts/measure/browser.mjs prices
node scripts/measure/browser.mjs selection
```

O roteiro intercepta a rede e usa o código real da interface. A paginação original fez uma requisição para zero resultados, duas para 1, `L−1` ou `L` e três para `L+1` ou `2L`, com `L` igual a 10 ou 50. Todos os itens apareceram em ordem. A última requisição das listas não vazias recebeu uma página vazia.

| Caso | Observação |
| --- | --- |
| T001/R002 | Os cartões com `null`, `0` e `12.34` mostraram R$ 0,00, R$ 0,00 e R$ 12,34. |
| T004/R002 | O lote incluiu os pedidos 0 e 50 de páginas diferentes. Ao marcar 1, buscar apenas 3 e marcar 3, o lote incluiu 1 e 3. |
| T005/R002 | Com 0 e 1 marcados, alterar 2 usou `/orders/2` e limpou a seleção. |

## Gravação na base descartável

A alteração individual retornou HTTP 200. Um lote com o primeiro ID repetido e outro inexistente também retornou 200 e alterou o existente. Enviar os dois primeiros IDs sem `status` preservou os estados, mas alterou os dois `updated_at` (HTTP 200). Um estado fora da enumeração retornou 400. Após restaurar os dois pedidos, a leitura dos 101 registros conferiu com o estado inicial. Esses casos não simulam falha intermediária nem concorrência.
