# Auditoria do módulo — Relatórios

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** vendas, ticket médio, canais, formas de pagamento, entregadores, repasses e cancelamentos.

## Comportamento confirmado

- Relatórios filtram por Hoje, últimos 7 dias, últimos 30 dias e todo o histórico.
- A janela diária é calculada no fuso `America/Sao_Paulo`.
- Faturamento considera vendas pagas e a data do recebimento; data de criação do pedido é exposta separadamente no painel operacional.
- Ticket médio é calculado por pedido pago.
- Totais são separados entre salão e delivery e por Pix, Dinheiro e Cartão.
- Repasses pendentes são limitados ao turno aberto e a recebimentos em dinheiro feitos por entregadores.
- Cancelamentos de item, comanda inteira e pedidos presenciais são apresentados no período.
- A exportação CSV permanece no handler central do aplicativo.

## Correção feita nesta auditoria

A auditoria encontrou uma divergência entre nomes de ação: o domínio e o backend podem registrar `cancelSalonOrder`, enquanto o relatório procurava somente `cancel_salon_order`. O filtro agora aceita ambos os formatos, além das variantes snake_case/camelCase de cancelamento delivery.

## Arquitetura

- `src/interface/pages/reports.js`: filtros, cálculos de apresentação e histórico.
- `app.js`: controle do período e exportação CSV.
- `private.pf_snapshot`: vendas pagas, pagamentos, turno, usuários, repasses e auditoria.
- `pf_orders.created_at` e `pf_payments.created_at` são datas distintas; não misturar faturamento por data de pedido com recebimento por data de pagamento.

## Cobertura

- `test/reports-page.test.js`: totais, ticket médio, canais, pagamentos, repasses, cancelamentos, escaping e estado vazio.
- A correção adiciona cobertura para o nome camelCase usado pelo backend.
- A validação de períodos inclui fuso de São Paulo e limites de data.

## Pendências

1. Validar CSV gerado em desktop/mobile, incluindo acentos e delimitadores.
2. Comparar relatório com totais SQL agregados por turno e período.
3. Testar pagamentos múltiplos e reembolsos/cancelamentos para não duplicar faturamento.
4. Validar acesso por papel e ausência de PII desnecessária.
5. Executar auditoria visual/browser no head atual.

## Critérios de aceite

- [x] Períodos usam o calendário de São Paulo.
- [x] Vendas pagas e data de pagamento são a base do faturamento.
- [x] Formas de pagamento e canais são separados.
- [x] Repasses pendentes respeitam o turno aberto.
- [x] Cancelamentos camelCase e snake_case são reconhecidos.
- [ ] Conferência dos totais contra SQL com massa sintética controlada; não foi criado banco isolado adicional.
- [ ] CSV validado com dados reais de teste.
- [x] Auditoria visual de todas as abas em light/dark e múltiplas larguras passou no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; não houve mudança posterior na UI deste módulo.
