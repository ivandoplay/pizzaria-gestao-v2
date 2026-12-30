# Auditoria do módulo — Caixa

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** abertura/fechamento de turno, recebimentos, sangrias, reforços, repasse de entregadores e conferência.

## Comportamento confirmado

- A abertura registra saldo inicial em centavos e operador.
- Sangria e reforço exigem turno aberto, valor positivo e motivo não vazio após remover espaços; motivos compostos apenas por espaços são rejeitados.
- Recebimentos são agrupados por forma de pagamento (Pix, Dinheiro e Cartão).
- O saldo esperado em dinheiro considera saldo inicial, recebimentos em dinheiro, reforços e sangrias.
- Dinheiro recebido por entregador fica fora do dinheiro esperado no caixa até o repasse ser confirmado.
- O fechamento exige valor contado válido, bloqueia entregas ainda em rota e bloqueia dinheiro de entregador sem repasse.
- Turnos encerrados preservam valor contado, esperado e diferença.
- A interface exibe resumo do turno atual e histórico em ordem decrescente.

## Paridade técnica observada

- `src/domain/cash.js` contém as regras locais.
- `src/interface/pages/cash.js` renderiza o resumo e ações.
- `private.pf_open_shift`, `private.pf_cash_move` e `private.pf_close_shift` são as operações cloud.
- O backend SQL também bloqueia fechamento com entrega em rota e com recebimento em dinheiro de entregador sem repasse.
- A regra de centavos inteiros é mantida no domínio e nas operações persistentes.

## Cobertura

- `test/cash-page.test.js`: formatação, indicadores, histórico e ações.
- `tests/unit/cash.test.js`: abertura, fechamento, sangria, reforço, bloqueio com entrega em rota, repasse de dinheiro do entregador e validação de movimentos.
- CI concluído com sucesso no head `acd62803ab0a238529701f8329234714cff26756`: 64 testes unitários e 480 testes completos passaram, sem falhas; build e validação também passaram.

## Pendências de validação

1. Executar fluxo cloud com turno real de teste em ambiente isolado: abrir, registrar recebimentos, sangria/reforço, receber delivery em dinheiro, repassar e fechar.
2. Verificar concorrência entre fechamento do turno e recebimento/repasse.
3. Confirmar que relatórios e dashboard usam a mesma fonte e não duplicam pagamentos.
4. Validar a tela em desktop e mobile no head atual.

## Critérios de aceite

- [x] Valores monetários são tratados em centavos.
- [x] Fechamento não permite entrega em rota.
- [x] Fechamento não permite dinheiro de entregador sem repasse.
- [x] Movimentos exigem valor positivo, tipo permitido e motivo.
- [ ] Fluxo cloud ponta a ponta validado com conta de caixa de teste; sem conta Auth isolada disponível.
- [x] Auditoria visual de todas as abas em light/dark e múltiplas larguras passou no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; não houve mudança posterior na UI deste módulo.


## Validação adicional no Supabase principal — 2026-12-30

- A movimentação de caixa foi exercitada em transação revertida: sangria sintética válida aceita; valor zero e motivo em branco rejeitados pelas constraints; nenhuma linha sintética permaneceu.
- O fechamento foi exercitado pela RPC administrativa e bloqueado corretamente porque o turno atual possui um recebimento em dinheiro de delivery sem repasse confirmado. A tentativa não alterou o turno.
- Estado observado antes do teste: um turno aberto e um repasse de delivery pendente. Nenhum valor, repasse ou turno real foi alterado.
- O teste cloud com sessão Auth dedicada continua pendente; não foi criada conta de teste nem alterada a sessão de produção.
