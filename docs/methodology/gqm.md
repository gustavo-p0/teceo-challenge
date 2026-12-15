[Início](../../CHANGES.md) · [Testes](../measurements/README.md)

# Objetivo, perguntas e métricas

No método [*Goal Question Metric* (GQM)][gqm], de Basili, Caldiera e Rombach (1994), o objetivo orienta as perguntas. Cada pergunta determina quais dados coletar e como interpretar os resultados.

**Objetivo:** avaliar, do ponto de vista de quem consulta o catálogo e gerencia pedidos, se as mudanças reduzem a espera e as pausas nas duas telas sem comprometer os dados exibidos ou gravados. A comparação usa a mesma base do desafio e repete as mesmas ações em cada versão.

Os códigos H01 a H09 identificam as [hipóteses](../decisions/hypotheses.md).

| Pergunta | Métricas | Hipóteses relacionadas |
| --- | --- | --- |
| **Q1.** Ao abrir a tela ou confirmar uma busca, o usuário vê os resultados mais cedo? | p95 (ms) da abertura ou do Enter até o primeiro quadro com os dados corretos na área visível, por tela e tipo de busca. | Versão integrada por tela, com destaque para H01, H02, H03, H05 e H08 |
| **Q2.** A API leva menos tempo para entregar a mesma página? | p95 (ms) por rota e filtro, consultas SQL por requisição e linhas examinadas. | H01, H02, H03 e H05 |
| **Q3.** Quanto tempo a API leva para confirmar a alteração de status? | p95 (ms) do envio à resposta por rota e tamanho de lote, número de comandos `UPDATE` e divergências entre pedidos solicitados e gravados. | H04 |
| **Q4.** Ao marcar um pedido, quanto tempo leva para a seleção aparecer? | p95 (ms) do clique à atualização visual e número de linhas renderizadas por clique. | H06 |
| **Q5.** A rolagem perde fluidez à medida que a lista cresce? | p95 do intervalo entre quadros (ms), número de pausas, duração acumulada e maior pausa (ms) por percurso e volume carregado. | H07 |
| **Q6.** Ao voltar ao catálogo, o cache reduz a espera, o tráfego ou ambos? | p95 (ms) até a exibição dos cartões, requisições HTTP, consultas SQL e bytes por retorno. Se o preço mudar, tempo até aparecer o novo valor. | H09 |
| **Q7.** As ações terminam com os dados corretos na tela e no banco? | Proporção de casos com divergência. Taxas de falha e de tempo excedido sobre o total de tentativas de cada cenário. | H01 a H09 e versão integrada |

Uma resposta mais rápida da API (Q2) não basta para concluir que o usuário esperou menos (Q1). Para isolar H08, iniciar o cronômetro no envio da requisição e registrar os bytes da resposta. Na comparação integrada, começar na ação do usuário. Usar o mesmo marco visual nas duas medições.

[Protocolo](experiment.md) · [Instrumentação](instrumentation.md)

[gqm]: https://www.cs.umd.edu/~basili/publications/technical/T89.pdf#page=3
