# Auditoria de paridade — Caixa

**Data:** 29/12/2026  
**Estado:** correções preventivas no módulo extraído; ainda não integrado ao router principal.

## Problemas encontrados

O módulo `src/interface/pages/cash.js` era mais simples que a tela de caixa em uso:
- não apresentava histórico de turnos encerrados;
- não mostrava a linha de dinheiro esperado no resumo do turno;
- omitia a explicação de que dinheiro em posse dos entregadores é excluído até a confirmação do repasse;
- formatava o saldo inicial sem converter centavos para reais: `(state.shift?.initial || 0 / 100).toFixed(2)`. Como os valores do domínio são centavos, o resultado poderia ficar 100 vezes maior.

## Correções realizadas

- Criado formatador único de moeda que recebe centavos e exibe BRL.
- Saldo inicial agora é convertido corretamente.
- Restaurados histórico de turnos, valor contado e diferença.
- Histórico aparece do turno mais recente para o mais antigo.
- Restaurada a linha de dinheiro esperado e a explicação sobre repasses de entregadores.
- Adicionada proteção de escape para conteúdo textual do histórico.
- Criados testes de renderização cobrindo moeda, resumo financeiro, ordem do histórico e estado vazio.

## Estado atual

O módulo foi integrado ao router principal em 30/12/2026. Abertura, sangria, reforço e fechamento continuam usando os handlers globais existentes; o módulo só substitui a renderização. A suíte inclui teste da rota e do contrato de payload das ações.

## Aceite

- Valores em centavos devem aparecer corretamente em reais.
- Dinheiro em posse dos entregadores não deve compor o dinheiro esperado até repasse confirmado.
- Reforços e sangrias devem compor o saldo esperado.
- Histórico deve manter valor contado e diferença.
- Ações de abrir, reforçar, sangrar e fechar turno devem continuar delegadas ao fluxo de ações existente.


## Integração gradual ao router — 30/12/2026

- O renderizador modular foi integrado à rota de Caixa.
- Corrigido o contrato do listener: as ações de Sangria e Reforço agora passam o tipo por `data-id`, que é o campo lido pelo handler global. O atributo anterior `data-kind` não era consumido e faria a operação chegar sem o tipo correto.
- Adicionado cabeçalho da página Caixa para manter hierarquia visual consistente.
- Histórico usa fuso explícito `America/Sao_Paulo`.
- Abertura, sangria, reforço e fechamento continuam delegados aos handlers centrais e às regras do domínio.
- A integração mantém os valores em centavos e o cálculo de dinheiro de entregadores pendente de repasse.
