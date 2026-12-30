# Módulo: Relatórios

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** indicadores de vendas, pagamentos, entregadores, repasses pendentes, cancelamentos e exportação CSV.

## Responsabilidade

Apresentar uma visão financeira e operacional do período selecionado. O módulo é somente leitura, com exceção do botão de confirmação de repasse, que continua encaminhado ao handler e à ação de domínio/backend existentes. A exportação CSV também permanece no handler central.

## Fontes e contrato

- `state.sales`: vendas pagas, valores em centavos, canal, pagamentos, turno, entregador, referência, data e estado de repasse.
- `state.users`: lista de entregadores e nomes.
- `state.shift`: turno atualmente aberto.
- `state.audit`: eventos de cancelamento.
- O período usa `sale.at`; no snapshot cloud esse campo representa o primeiro recebimento associado à venda.
- Os períodos disponíveis são Hoje, últimos 7 dias, últimos 30 dias e todo o histórico, calculados no fuso `America/Sao_Paulo`.

## Indicadores

- Total vendido e quantidade de pedidos pagos.
- Ticket médio por pedido pago.
- Vendas de salão e delivery.
- Totais por Pix, dinheiro e cartão.
- Vendas atribuídas a cada entregador, com distribuição por forma de pagamento.
- Repasses em dinheiro pendentes do turno aberto.
- Cancelamentos de item, comanda inteira e delivery registrados no período, com responsável, data e motivo.

## Exportação

O botão Exportar CSV mantém o handler central existente. O arquivo usa os dados do mesmo período selecionado e mantém proteção contra fórmulas injetadas em células CSV.

## Auditoria e correções

O renderizador anterior estava incompleto e não refletia o relatório usado no runtime. Tinha somente total vendido e ticket médio, não apresentava canais, entregadores, repasses ou cancelamentos e continha marcação HTML inválida no nome da forma de pagamento.

Nesta etapa:

- O renderizador foi ampliado para reproduzir os dados e ações do runtime.
- A rota de Relatórios foi integrada ao router modular.
- O seletor de período continua ligado ao estado global e à exportação.
- Os dados dinâmicos são escapados. O relatório inclui cancelamentos de item, comanda inteira e delivery, não apenas cancelamentos de item.
- A confirmação de repasse preserva o evento `data-action="remit"`.
- A exportação CSV preserva o evento `data-action="export"`.
- A lógica de período respeita o fuso de São Paulo e não mistura vendas fora da janela selecionada.

## Testes

`test/reports-page.test.js` cobre totais, ticket médio, canais, pagamentos, repasses do turno aberto, cancelamentos, escaping, estado vazio, período e exportação. `test/app.test.js` cobre a integração da rota.

## Limites

- A página é administrativa; os demais papéis não recebem a rota de Relatórios.
- O período das vendas é baseado no timestamp de pagamento/recebimento disponível no snapshot, não no momento de criação do pedido.
- Repasses pendentes são apresentados separadamente e limitados ao turno aberto, independentemente do filtro histórico, porque são uma pendência operacional atual.
- Não há gráfico temporal nesta etapa; os indicadores e listas preservam a informação que o runtime já oferecia.
