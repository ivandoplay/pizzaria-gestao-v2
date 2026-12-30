# Auditoria do módulo — Mesas e comandas

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** mapa do salão, ciclo de comanda, inclusão em lotes, cancelamentos, recebimento, vínculo de pedido WhatsApp e impressão para cozinha.

## Comportamento confirmado

- O mapa apresenta mesas ocupadas/livres e filtros; a ocupação é determinada pela existência de comanda ou itens.
- A identificação da mesa é obrigatória, limitada a 60 caracteres e única sem diferenciar maiúsculas/minúsculas.
- Mesas com comanda ou itens não podem ser excluídas.
- Um pedido novo pode ser adicionado à comanda existente quando os itens anteriores já foram enviados.
- O lote novo é enviado separadamente à cozinha; os itens antigos não são reimpressos.
- Itens enviados e ainda pendentes de impressão exibem estados distintos.
- Cancelamento de item do salão devolve estoque; se já enviado, gera aviso à cozinha.
- Cancelamento integral exige motivo, preserva histórico e gera um único aviso para os itens já enviados.
- Itens de origem WhatsApp não podem ser cancelados individualmente nem como parte de cancelamento integral.
- Recebimento exige que todos os itens estejam enviados, turno aberto e valores de pagamento somando exatamente o total.
- A modalidade aparece no ticket da cozinha como `CONSUMO NO LOCAL`; a configuração é por pedido, não por produto.

## Integração WhatsApp → mesa

- O vínculo é feito pelo código do pedido, sem duplicar pedido, itens ou impressão.
- Só aceita pedido WhatsApp confirmado, ainda não pago, sem entregador e sem mesa vinculada.
- Pedido residencial `delivery` não pode ser convertido em comanda de mesa. Retirada e consumo no local podem ser vinculados.
- O vínculo preserva a origem WhatsApp, a modalidade original e a proteção contra cancelamento.
- Depois do vínculo, o garçom pode acrescentar novos itens à mesma comanda; esses itens recebem origem `salon` e seguem o fluxo normal.
- O pedido vinculado conserva o identificador original.
- A ação é disponível apenas no backend cloud; o preview demonstrativo não deve exibir um botão que não consegue executar.

## Auditoria técnica

- `src/interface/pages/tables.js` e `src/interface/pages/order-builder.js` cuidam da renderização. O renderer de detalhe agora recebe corretamente as opções `ui`, corrigindo o acesso a `allowWhatsAppAttachment` que causava `ReferenceError` no fluxo de mesas.
- `src/domain/tables.js` centraliza validação e ciclo de vida da mesa.
- `src/domain/orders.js` centraliza inclusão, envio, cancelamento, pré-conta e pagamento local.
- `app.js` ainda coordena estado do carrinho, handlers e persistência de operações cloud. A modularização visual não significa que todos os handlers já foram extraídos.
- `private.pf_action` e funções privadas do Supabase são a autoridade para operações cloud.
- A integração WhatsApp/mesa está implementada por migration SQL, não pelo domínio de demonstração local.

## Cobertura existente e adicionada

- `test/tables-page.test.js`: mapa, filtros, total, escaping, estado de impressão, proteção de itens WhatsApp e disponibilidade do vínculo.
- `tests/unit/orders.test.js`: estoque, envio, cancelamento individual/integral, pré-condições de pagamento.
- `tests/unit/tables.test.js`: ciclo de vida de mesa, nomes duplicados, exclusão, filtros, totais e envio de novos lotes.
- Validações SQL anteriores para vínculo WhatsApp foram executadas em transação com rollback; não houve persistência. As migrations relacionadas já foram aplicadas no projeto Supabase principal com autorização do coordenador; o fluxo cloud ponta a ponta ainda precisa de regressão controlada.

## Pontos que ainda exigem validação

1. Executar migrations de integração em banco isolado, incluindo vínculo repetido/idempotente, conflito com mesa ocupada, pedido já pago/despachado, preservação de origem e proteção de cancelamento.
2. Validar concorrência entre dois operadores vinculando pedidos ou enviando lotes para a mesma mesa.
3. Testar a sequência completa: pedido WhatsApp elegível → vínculo por código → novo lote do garçom → pré-conta → pagamento → mesa liberada.
4. Confirmar visualmente em desktop e mobile que o vínculo, os itens protegidos e os itens novos ficam claramente diferenciados.
5. Extrair handlers de mesa/carrinho de `app.js` somente depois da paridade funcional estar coberta, sem duplicar regra cloud.

## Critérios de aceite

- [x] Mesa ocupada não pode ser excluída.
- [x] Nomes de mesa são normalizados e únicos.
- [x] Lotes novos não repetem itens já enviados.
- [x] Cancelamento individual/integral preserva as regras e os avisos de cozinha.
- [x] Itens WhatsApp permanecem protegidos.
- [x] Pedido elegível pode ser vinculado à mesa por código no cloud.
- [x] Preview demonstrativo não anuncia uma ação cloud indisponível.
- [x] Migration de vínculo e proteção aplicada no Supabase principal com autorização; fluxo SQL foi validado em transação com `ROLLBACK`. Banco isolado adicional não foi criado para evitar custo.
- [ ] Fluxo cloud ponta a ponta validado com contas e pedidos de teste; depende de contas Auth dedicadas e janela de homologação.
- [x] Auditoria visual e navegador mobile passaram no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; o commit `ee46a895fb860d3922c54b693f90b2abfbfe54c3` posterior alterou apenas uma expectativa de teste, sem mudar o código da interface.

- [ ] Repetir a verificação visual do fluxo de mesas no head atual após a correção de encaminhamento das opções `ui` ao renderer; o teste automatizado e o build passaram, mas a inspeção visual registrada é anterior.

- CI no head `acd62803ab0a238529701f8329234714cff26756`: 64 testes unitários e 480 testes completos passaram, sem falhas; build e validação também passaram.
