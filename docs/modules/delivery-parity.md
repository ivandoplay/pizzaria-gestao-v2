# Auditoria do módulo — Delivery, retirada e consumo local

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** pedidos delivery, retirada, consumo local, atribuição de entregador, falha, pagamento e cancelamento.

## Comportamento confirmado

- A lista diferencia entrega residencial, retirada no balcão e consumo no local.
- Entregadores autenticados veem somente entregas atribuídas a eles.
- Pedidos confirmados e falhados podem ser despachados; a reentrega mantém o pedido original.
- O entregador confirma o pagamento efetivamente recebido; dinheiro e troco são registrados.
- Dinheiro recebido pelo entregador exige repasse antes do fechamento do turno.
- Falha de entrega mantém o pedido e o motivo no histórico; não equivale a cancelamento.
- Pedidos de entrega residencial não podem ser cancelados.
- Pedidos de origem WhatsApp não podem ser cancelados, independentemente da modalidade.
- Cancelamento é permitido somente para pedidos presenciais de origem staff, nas modalidades retirada e consumo local, quando confirmados ou falhados.
- O ticket de cozinha identifica a modalidade; taxa de entrega só pertence à modalidade residencial.
- A interface agora distingue pagamento previsto de pagamento recebido e não deixa o motivo de falha ser escondido pela forma de pagamento prevista.

## Arquitetura

- `src/interface/pages/delivery.js`: lista, filtros, busca, ações por papel e modalidade.
- `src/domain/delivery.js`: criação, despacho, conclusão, falha e repasse local.
- `private.pf_action`: ações cloud, permissões e transações.
- `private.pf_snapshot`: pedidos, modalidades, origem, pagamento e entregador.
- A tabela `pf_orders` é a fonte canônica; não existe uma segunda tabela de pedidos para delivery.

## Cobertura

- `test/delivery-page.test.js`: estados, modalidades, filtros, permissões, cancelamento e labels de pagamento.
- `tests/unit/delivery.test.js`: criação, taxa, despacho, conclusão, falha, reatribuição e permissões.
- `202612290001_dashboard_order_date_and_delivery_cancel_guard.sql`: expõe modalidade e protege cancelamentos.
- `202612300003_kitchen_ticket_fulfillment_label.sql`: identifica modalidade nos tickets.

## Pendências

1. Validar em banco isolado a sequência de entrega residencial, falha, reatribuição e conclusão.
2. Testar concorrência de despacho por dois operadores e tentativa de conclusão por entregador não atribuído.
3. Testar pagamento em dinheiro, troco e repasse antes/depois de fechamento.
4. Confirmar que pickup/dine-in não recebem taxa residencial e não são tratados como rota de motoboy.
5. Validar a apresentação de endereço e dados de clientes com acesso mínimo por papel.
6. Rodar auditoria visual e mobile no head atual.

## Critérios de aceite

- [x] Entrega, retirada e consumo local são diferenciados.
- [x] Entregador vê apenas suas entregas.
- [x] Falha pode ser reatribuída sem criar pedido duplicado.
- [x] Pagamento previsto não é apresentado como pagamento recebido.
- [x] Entrega residencial e pedido WhatsApp não podem ser cancelados.
- [x] Cancelamento de retirada/consumo local tem escopo restrito.
- [ ] Fluxo cloud ponta a ponta validado com conta de delivery de teste; depende de credenciais dedicadas.
- [x] Auditoria visual de todas as abas em light/dark e múltiplas larguras passou no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; não houve mudança posterior na UI deste módulo.


## Recuperação dos helpers de ações — 2026-12-30

- Restaurados no banco principal os helpers que o roteador `private.pf_action` já chamava, mas que estavam ausentes: `pf_dispatch`, `pf_delivered`, `pf_failed` e `pf_pickup_pay`.
- Despacho valida caixa aberto, entregador ativo e fulfillment `delivery`; falhas mantêm o entregador vinculado e permitem redispatch; confirmação valida método, valor recebido e vínculo do motorista.
- `pickupPay` aceita `pickup` e `dine_in`, sem taxa de entrega, e gera comprovante quando solicitado.
- Migrations 57 e 58 foram testadas em transação com rollback. Os cenários de despacho, falha, redispatch, entrega paga, retirada paga e consumo local pago passaram; zero dados sintéticos persistidos.
- O teste cloud com contas reais de cada papel e a impressora física continuam pendentes.
