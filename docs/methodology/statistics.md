[Início](../../CHANGES.md) · [Testes](../measurements/README.md)

# Como interpretar os resultados

O percentil 95 (p95) é o tempo que pelo menos 95% das observações não ultrapassam. O [protocolo](experiment.md) define os pares de versões. Os códigos H01 a H09 identificam as [hipóteses](../decisions/hypotheses.md). As perguntas Q1 a Q7 vêm do [modelo de medição](gqm.md).

Avaliar cada intervenção e a versão integrada separadamente. Os dez pares previstos permitem descrever a amostra local. A regra inferencial abaixo exige, além da precisão, uma amostra que permita estimar a cauda com cobertura adequada. Essa condição não foi demonstrada neste estudo.

- **Todo o intervalo acima de 10%:** rejeitar H₀. A redução supera a meta.
- **Todo o intervalo abaixo de 10%:** a redução ficou aquém da meta.
- **O intervalo inclui 10% ou a precisão é insuficiente:** resultado inconclusivo.

Para recomendar uma mudança, exigir [equivalência funcional](../quality/equivalence.md) e respeito às tolerâncias de cada cenário (Q7). Dois exemplos hipotéticos mostram por que essas verificações importam:

- **Falhas:** com nove respostas de 100 ms e uma de 500 ms, o p95 é 500 ms. Se a última requisição passar a expirar, o p95 dos sucessos cai para 100 ms. A aparente melhora de 80% esconde uma falha em dez tentativas.
- **Cache:** se os cartões aparecerem em 80 ms nas duas versões e as requisições caírem de três para zero, houve economia de chamadas. A espera permaneceu igual.

<details>
<summary>Como calcular a redução do p95 e o intervalo de confiança</summary>

O [analisador](../../scripts/measure/analyze.mjs) usa a semente `8954`. O campo `interval` fica nulo quando há menos de dois pares ou uma sessão sem p95 utilizável. Um p95 ausente ou igual a zero na referência impede calcular a redução.

Ordenar os `n` tempos de cada cenário e usar a posição `0,95 × n`, arredondada para cima, contando a partir de 1. A redução percentual é `100 × (p95 de referência − p95 novo) / p95 de referência`. Para H03, a referência é B.

Para estimar o intervalo de confiança de 95%, usar [reamostragem pareada (*bootstrap*)][bootstrap]. Sortear com reposição tantos pares de sessões independentes quantos foram observados, mantendo juntos os eventos de cada sessão. Recalcular os dois p95 e a redução a cada reamostragem. Repetir 10 mil vezes, registrar a semente do sorteio e usar os percentis 2,5 e 97,5 das reduções. Assim, quadros consecutivos de uma rolagem não contam como sessões independentes.

As reamostragens não recuperam observações ausentes. Se 6% das ações levarem 400 ms e as demais 80 ms, a chance de 20 ações independentes não incluírem nenhuma das mais lentas será de aproximadamente 29% (`0,94²⁰`). Verificar a precisão nas duas versões antes de interpretar o intervalo.

</details>

[bootstrap]: https://steverozen.github.io/biostat707_2026/lectures/w12/w12_supplement_paired_bootstrap.html
