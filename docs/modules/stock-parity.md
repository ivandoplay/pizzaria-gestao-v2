# Auditoria do módulo — Estoque

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** saldo por produto, mínimo, esgotados, movimentações e histórico.

## Comportamento confirmado

- Só produtos com controle de estoque aparecem na lista de saldos.
- Produtos ativos são classificados como em estoque, estoque baixo ou esgotados; inativos continuam filtráveis.
- Estoque baixo considera saldo menor ou igual ao mínimo. Esgotado significa saldo zero.
- Entradas, saídas/perdas e ajustes para saldo contado são feitos pela ação de movimentação.
- Movimentação exige quantidade inteira não zero, motivo e saldo final não negativo.
- Ajuste por contagem usa o saldo esperado como precondição para rejeitar alteração concorrente.
- Preço pode ser ajustado junto com movimento de produtos comuns; preço de pizza deve ser alterado na tabela de preços por tamanho.
- Histórico mostra até 30 eventos recentes, com motivo, operador, variação e saldo resultante.
- Produtos sem controle usam `stock = null` e não aparecem na aba de estoque.

## Arquitetura

- `src/interface/pages/stock.js`: filtros, alertas, saldos e histórico.
- `src/domain/catalog.js`: validação e mutação de estoque.
- `core.js`: orquestra ação local e controle de concorrência por saldo esperado.
- `private.pf_action` e `private.stock_delta`: validação e persistência cloud.

## Cobertura

- `test/stock-page.test.js`: indicadores, filtros, busca, histórico, escaping e ações.
- `tests/unit/catalog.test.js`: movimentação, preço, saldo, estoque controlado e validação de concorrência.
- `supabase/migrations/202612250010_admin_stock_safety.sql`: controle otimista de saldo e reversão de ingredientes/sabores em cancelamentos.

## Pendências

1. Executar cenários de concorrência no banco isolado: duas movimentações com o mesmo saldo esperado; somente uma pode ser aceita.
2. Validar estoque insuficiente em produto simples, pizza com múltiplos sabores e borda.
3. Confirmar que cancelar item/comanda/devolução de delivery repõe exatamente os componentes reservados, sem duplicar estoque.
4. Confirmar que itens históricos não mudam quando produto, preço ou ingrediente é editado.
5. Auditar visualmente listas extensas e histórico no celular.

## Critérios de aceite

- [x] Produtos sem controle não aparecem como saldo zero.
- [x] Estoque baixo e esgotado são estados diferentes.
- [x] Quantidade inválida e saldo negativo são bloqueados.
- [x] Ajuste de contagem rejeita saldo desatualizado.
- [x] Preço de pizza não pode ser alterado pela movimentação de estoque.
- [ ] Concorrência cloud validada com sessões/contas de teste; não criar banco/branch adicional para este teste.
- [x] Auditoria visual de todas as abas em light/dark e múltiplas larguras passou no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; não houve mudança posterior na UI deste módulo.


## Validação SQL adicional — 2026-12-30

- A RPC administrativa de estoque foi exercitada em transação revertida: criação de produto controlado, entrada de 5 unidades, rejeição de saída superior ao saldo e rejeição de atualização com `expectedStock` desatualizado.
- As duas tentativas inválidas preservaram o saldo dentro da transação; todos os dados sintéticos foram revertidos.
- Concorrência real entre sessões cloud permanece pendente; o teste transacional não substitui duas sessões simultâneas.
