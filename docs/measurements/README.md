[Início](../../CHANGES.md) · [Protocolo](../methodology/experiment.md) · [Resultados](../results.md)

# Registro de testes

O [modelo de medição](../methodology/gqm.md) define as perguntas (Q). Cada [hipótese](../decisions/hypotheses.md) tem um código H. Os controles de paginação e índice isolam efeitos que podem interferir nas comparações.

O código T identifica o teste. Cada execução recebe um número R dentro do teste. Um traço indica que ainda não há execução registrada. Os casos sintéticos registram comportamento; o piloto calibra a coleta; os experimentos comparam versões.

Para uma nova coleta, crie um diretório em `pilot`, `experiments` ou `integrated`, seguido do teste e da execução. Exemplo: `experiments/T102/R001/`. Preserve as execuções anteriores. Registre em `manifest.json` os identificadores, versões, ambiente, base e parâmetros. Junte as amostras, falhas, diagnóstico e análise pertinentes, sem dados pessoais.

## Casos sintéticos

| Teste | Objeto | Hipótese ou controle | Pergunta | Execução |
| --- | --- | --- | --- | --- |
| T001 | Produto sem SKU e preço zero | H01, H08 | Q7 | [R001](../quality/synthetic-cases.md), [R002](../../scripts/measure/golden/README.md) |
| T002 | Arredondamento da média unitária | H02, H03 | Q7 | [R001](../quality/synthetic-cases.md) |
| T003 | Influência da ordem da soma | H02, H03 | Q7 | [R001](../quality/synthetic-cases.md), [R002](../../scripts/measure/golden/README.md) |
| T004 | Seleção entre buscas | H04, H06 | Q7 | [R001](../quality/synthetic-cases.md), [R002](../../scripts/measure/golden/README.md) |
| T005 | Alteração individual com seleção ativa | H04, H06 | Q7 | [R001](../quality/synthetic-cases.md), [R002](../../scripts/measure/golden/README.md) |
| T006 | Resposta atrasada | H04, H06 | Q7 | [R001](../quality/synthetic-cases.md) |
| T007 | Falha parcial na gravação | H04 | Q7 | [R001](../quality/synthetic-cases.md) |
| T008 | Gravações sobrepostas | H04 | Q7 | [R001](../quality/synthetic-cases.md) |
| T009 | Buscas simultâneas | H05, H09 | Q7 | [R001](../quality/synthetic-cases.md) |
| T010 | Recuperação após busca rejeitada | H05, H09 | Q7 | [R001](../quality/synthetic-cases.md) |

## Piloto

| Teste | Objeto | Hipótese ou controle | Pergunta | Execução |
| --- | --- | --- | --- | --- |
| T011 | Caracterização da base restaurada | H01–H05 | Q2 | [R001](pilot/T011/R001/) |
| T012 | Primeira página do catálogo | H01 | Q2 | [R001](pilot/T012/R001/) |
| T013 | Primeira página de pedidos | H02, H03 | Q2 | [R001](pilot/T013/R001/) |
| T014 | Busca textual | H05 | Q2 | [R001](pilot/T014/R001/) |
| T015 | Seleção de pedidos | H06 | Q4 | [R001](pilot/T015/R001/) |
| T016 | Rolagem das listas | H07 | Q5 | [R001](pilot/T016/R001/) |
| T017 | Retorno ao catálogo | H09 | Q6 | [R001](pilot/T017/R001/) |
| T018 | Atualização de status | H04 | Q3, Q7 | [R001](pilot/T018/R001/) |

## Experimentos isolados

| Teste | Objeto | Hipótese ou controle | Pergunta | Execução |
| --- | --- | --- | --- | --- |
| T101 | Eliminar consultas por produto-cor | H01 | Q1, Q2 | [R002](experiments/T101/R002/), [R003](experiments/T101/R003/) |
| T102 | Buscar itens dos pedidos em lote | H02 | Q1, Q2 | [R001](experiments/T102/R001/) |
| T103 | Agregar valores no banco | H03 | Q2 | [não executado](../results.md#testes-não-executados) |
| T104 | Atualizar pedidos em lote | H04 | Q3 | [R001](experiments/T104/R001/) |
| T105 | Otimizar buscas textuais | H05 | Q1, Q2 | [não executado](../results.md#testes-não-executados) |
| T106 | Reduzir renderizações na seleção | H06 | Q4 | [R001](experiments/T106/R001/) |
| T107 | Virtualizar listas | H07 | Q5 | [R001](experiments/T107/R001/) |
| T108 | Reduzir o volume das respostas | H08 | Q1 | [não executado](../results.md#testes-não-executados) |
| T109 | Reutilizar dados em cache | H09 | Q6 | [não executado](../results.md#testes-não-executados) |
| T110 | Eliminar a requisição vazia adicional | Controle de paginação | Q1, Q5 | [R001](experiments/T110/R001/) |
| T111 | Avaliar índice em `order_items.order_id` | Controle de acesso aos dados | Q2 | [R001](experiments/T111/R001/) |

## Versão integrada

| Teste | Objeto | Hipótese ou controle | Pergunta | Execução |
| --- | --- | --- | --- | --- |
| T201 | Equivalência funcional da versão integrada | Conjunto | Q7 | [R001](experiments/T201/R001/) |
| T202 | Desempenho integrado do catálogo | Conjunto | Q1, Q2, Q5, Q6 | [não executado](../results.md#o-que-não-foi-feito) |
| T203 | Desempenho integrado dos pedidos | Conjunto | Q1 a Q5 | [não executado](../results.md#o-que-não-foi-feito) |
| T204 | Regressões de desempenho e confiabilidade | Conjunto | Q1 a Q7 | [não executado](../results.md#o-que-não-foi-feito) |
| T205 | Reprodução da entrega em ambiente limpo | Conjunto | Q7 | [não executado](../results.md#o-que-não-foi-feito) |
