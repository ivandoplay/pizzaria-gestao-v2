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
- `src/domain/reports.js` centraliza períodos, resumo financeiro, datas locais e geração segura do CSV; `app.js` mantém somente o evento de download.

## Correção feita nesta auditoria

A auditoria encontrou uma divergência entre nomes de ação: o domínio e o backend podem registrar `cancelSalonOrder`, enquanto o relatório procurava somente `cancel_salon_order`. O filtro agora aceita ambos os formatos, além das variantes snake_case/camelCase de cancelamento delivery.

## Arquitetura

- `src/domain/reports.js`: regras de período, consolidação, datas e CSV.
- `src/interface/pages/reports.js`: renderização e apresentação.
- `app.js`: controle do período e acionamento do download.
- `private.pf_snapshot`: vendas pagas, pagamentos, turno, usuários, repasses e auditoria.
- `pf_orders.created_at` e `pf_payments.created_at` são datas distintas; não misturar faturamento por data de pedido com recebimento por data de pagamento.

## Cobertura

- `tests/unit/reports.test.js`: períodos São Paulo, reconciliação de resumo, formas de pagamento, repasses, CSV brasileiro e neutralização de fórmulas.
- `test/reports-page.test.js`: totais, ticket médio, canais, pagamentos, repasses, cancelamentos, escaping e estado vazio.
- `test/app.test.js`: integração do handler de período/exportação com os helpers extraídos.
- A validação de períodos inclui fuso de São Paulo e limites de data.

## Pendências

1. Validar o arquivo CSV efetivamente baixado em desktop/mobile com uma sessão de teste.
2. Testar pagamentos múltiplos e reembolsos/cancelamentos adicionais para garantir ausência de duplicidade em casos operacionais menos comuns.
3. Validar acesso por papel e ausência de PII desnecessária com contas Auth dedicadas.

## Critérios de aceite

- [x] Períodos usam o calendário de São Paulo.
- [x] Vendas pagas e data de pagamento são a base do faturamento.
- [x] Formas de pagamento e canais são separados.
- [x] Repasses pendentes respeitam o turno aberto.
- [x] Cancelamentos camelCase e snake_case são reconhecidos.
- [x] Totais e pagamentos do snapshot reconciliados com agregação SQL das tabelas de origem; transação de leitura revertida, sem alterações persistidas.
- [x] Regressão SQL com cancelamento antigo + 305 eventos gerais: todos os cancelamentos permanecem no snapshot e a trilha geral continua limitada aos 300 mais recentes; fixtures revertidas.
- [x] CSV com dados sintéticos testado para separadores brasileiros, acentos, datas São Paulo e proteção contra formula injection.
- [x] Auditoria visual e browser mobile passaram no commit `b790d63c89b6d4d3d98bc2117ad48d885b3f356b`; a UI não mudou nos commits seguintes, que ajustaram apenas testes.
