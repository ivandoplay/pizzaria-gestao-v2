# Auditoria de paridade — Mesas e comandas

**Data:** 29/12/2026  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Estado:** diagnóstico concluído; migração para o módulo novo ainda não autorizada tecnicamente por falta de paridade.

## Implementação em uso

A tela atual permanece dentro de `app.js`. Ela possui dois contextos:

1. Mapa de mesas, com filtro Todas/Ocupadas/Livres.
2. Detalhe da mesa/comanda, com itens, total, envio de pendentes, pré-conta, recebimento/divisão, novo pedido e cancelamentos.

O fluxo de pedido também usa `tableMode`, `cart`, `cartOrderId`, `batchUncertain`, `pendingSalon` e operações assíncronas. Essas variáveis protegem contra troca de mesa durante uma operação, repetição de envio e perda de carrinho.

## Módulo extraído

`src/interface/pages/tables.js` atualmente renderiza apenas um mapa simplificado:
- totais de mesas ocupadas e livres;
- botões de filtro;
- cartões que disparam `tableSelect`.

O módulo não implementa o detalhe da comanda nem consome o argumento `actions`. Também não reflete o filtro selecionado na lista: chama `filterTables(state, "all")` independentemente do filtro clicado.

## Matriz de paridade

| Recurso | Runtime atual | Módulo extraído |
|---|---|---|
| Mapa de mesas | Sim | Parcial |
| Filtro Todas/Ocupadas/Livres | Sim | Botões presentes, filtro não aplicado |
| Seleção de mesa | Sim | Ação presente |
| Detalhe da comanda | Sim | Ausente |
| Novo pedido | Sim | Ausente |
| Enviar itens pendentes | Sim | Ausente |
| Pré-conta | Sim | Ausente |
| Receber/dividir pagamento | Sim | Ausente |
| Cancelar item individual | Sim | Ausente |
| Cancelar comanda inteira com motivo | Sim | Ausente |
| Aviso de cancelamento para cozinha | Sim, pelo fluxo de domínio/backend | Ausente no módulo de interface |
| Gerenciamento de mesa (criar/editar/excluir) | Sim | Ausente |
| Proteção de operação incerta e carrinho | Sim | Ausente |

## Decisão técnica

**Não substituir o bloco atual por `tables.js` ainda.** Isso removeria fluxos operacionais essenciais da pizzaria.

A migração deve aguardar:
1. Contrato explícito de estado de interface (mesa selecionada, modo mapa/detalhe/pedido, carrinho e operação pendente).
2. Renderização equivalente do mapa e detalhe.
3. Delegação de ações sem duplicar listeners nem lógica de domínio.
4. Testes de paridade para todos os recursos da matriz.
5. Testes de regressão de estoque, caixa, impressão e cancelamento na cozinha.

## Regra de aceite

A migração só pode ser considerada concluída quando a versão modular passar pelos mesmos cenários da tela atual, inclusive os caminhos de falha e operação incerta. A simples presença do arquivo ou a renderização do mapa não é aceite suficiente.


## Evolução do módulo (29/12/2026)

Foi ampliado o módulo de interface sem conectá-lo ainda ao router:

- O mapa agora aplica o filtro recebido (Todas/Ocupadas/Livres), em vez de sempre listar todas.
- Inclui contagens, total por mesa, estado vazio e ação de nova mesa.
- Implementado detalhe da comanda com totais, itens, observações e status de impressão.
- Preservadas as ações existentes por `data-action`: voltar, gerenciar mesa, novo pedido, enviar pendentes, pré-conta, receber/dividir, cancelar item e cancelar comanda.
- Textos dinâmicos são escapados antes de entrar no HTML.
- Mesa removida ou não encontrada apresenta estado recuperável, sem quebrar a tela.
- Criados testes para filtros, contagens, totais, escaping, ações e status de impressão.

### Limite ainda aberto

O fluxo de criação/edição do pedido (modo de carrinho) continua no runtime principal, pois depende de estado e garantias fora da página: `cart`, `cartOrderId`, `batchUncertain`, `pendingSalon`, confirmação de operação incerta, edição de itens e envio em lote. Não criar uma segunda implementação desse fluxo dentro da página.

### Próximo critério antes de integrar

O router precisa fornecer explicitamente `mode`, `filter` e `tableId` à página, além de preservar o ciclo de vida do carrinho e os listeners de ações. A integração só deve ocorrer depois de testes de regressão cobrirem os modos mapa, detalhe e carrinho, inclusive falhas de rede/operação incerta.


## Auditoria adicional do domínio

A validação de nomes já removia espaços nas extremidades para comparar duplicidade, mas criação/edição persistiam o valor original recebido. Isso permitia gravar nomes com espaços acidentais. O domínio agora persiste o nome normalizado retornado pela validação. Testes cobrem criação, edição, duplicidade sem distinção de maiúsculas/minúsculas e bloqueio de exclusão de mesa ocupada.

## Validação automatizada

No head anterior à correção adicional do domínio, a suíte completa passou com **372 testes e zero falhas**, incluindo os novos testes de renderização de Mesas e comandas e Caixa. A validação, build e regressões também passaram. O smoke real NVIDIA foi **ignorado por ausência de credencial** — o status geral verde não representa uma chamada real ao provedor. A auditoria visual e o navegador móvel ainda estavam em execução naquele checkpoint. A nova correção do domínio e seu teste aguardam a rodada seguinte de CI.


### Ajuste da fixture de teste

A primeira execução da nova bateria do domínio revelou uma expectativa incorreta no próprio teste: ele exigia que a edição rejeitasse manter o nome da mesa atual, embora a regra de domínio corretamente exclua a própria mesa da verificação de duplicidade. Corrigi a fixture para tentar renomear uma mesa com o nome de uma segunda mesa existente. A lógica de produção não foi alterada por essa falha. A nova execução de CI é necessária para confirmar o ajuste.


## Integração gradual ao router — 30/12/2026

- O renderizador modular foi integrado aos modos **mapa** e **detalhe** da rota de Mesas.
- O modo `order` continua encaminhado para `orderView()` no runtime principal, preservando carrinho, edição de itens, envio em lote, estado de envio incerto e recuperação após perda de conexão.
- A interface modular mantém os mesmos `data-action` já atendidos pelos handlers globais.
- O mapa preserva filtros e contagens, e o detalhe preserva pré-conta, recebimento/divisão, envio de pendentes, cancelamento individual e cancelamento integral.
- A integração não duplica lógica de mutação nem altera regras de banco.
- Teste de rota verifica os modos mapa/detalhe modulares e o carrinho legado.

### Pendência

O fluxo de pedido permanece acoplado ao `app.js` por decisão de segurança e paridade. A próxima extração deve tratar o carrinho como componente de aplicação compartilhado, não como uma segunda implementação dentro da página.


## Integração de pedidos WhatsApp à mesa — 30/12/2026

- A mesa livre oferece a ação **Vincular pedido WhatsApp**, recebendo o código numérico do pedido.
- A operação é transacional e aceita apenas pedido WhatsApp confirmado, ainda não pago, sem entregador atribuído e ainda não associado a outra mesa.
- O pedido original é reaproveitado: mantém seu ID, itens, origem WhatsApp, modalidade e registros de impressão. Não cria pedido, item ou impressão duplicados.
- O pedido passa a ser uma comanda aberta do salão, mantendo a origem WhatsApp e o fulfillment original.
- O snapshot expõe a origem da comanda e de cada item. Itens WhatsApp ficam protegidos; itens novos do garçom recebem origem salão.
- A proteção é aplicada na interface, no domínio e nas funções SQL: item WhatsApp não pode ser cancelado; comanda inteira com item WhatsApp ativo não pode ser cancelada; rotas de cancelamento delivery também bloqueiam origem WhatsApp.
- Pedidos já pagos, despachados, vinculados, não confirmados ou sem itens ativos são rejeitados.
- Uma mesa que já possui comanda aberta não aceita outro pedido por esta operação; a associação não faz merge implícito nem duplica itens.

### Validação desta etapa

- A migration foi executada em transação de teste contra o schema Supabase conectado e revertida com ROLLBACK.
- Asserções confirmaram que as novas ações SQL, proteção de cancelamento, origem dos itens e campos do snapshot são gerados corretamente.
- Foi verificado que a coluna de origem não permaneceu no banco após o rollback.
- A migration ainda não foi aplicada em produção. Na validação mais recente, 453 testes Node passaram sem falhas; type-check Deno, testes do webhook, build e isolamento do preview também passaram. A validação SQL funcional anterior cobriu associação, idempotência, origem, cancelamentos, snapshot e taxa de entrega em transação revertida. A sequência completa de migrations foi validada em transação SQL revertida, incluindo rótulos e avisos de cancelamento.

- Regra atualizada pelo gerente: pedidos originalmente de delivery residencial não podem ser associados a mesas. A regra anterior de conversão e exclusão da taxa do total da mesa foi substituída pela restrição local-only da migration `202612300002_restrict_whatsapp_table_attachment_to_local_fulfillment.sql`.

- A validação SQL foi repetida com as migrations anteriores de cancelamento e aviso à cozinha aplicadas em sequência, seguida da nova migration, dentro de uma única transação revertida. Isso confirmou a compatibilidade com as funções dedicadas já existentes.

- Na visualização da mesa, a modalidade operacional passa a ser consumo no local; a modalidade original do pedido WhatsApp continua registrada e é exibida separadamente para auditoria. O snapshot de vendas também mantém a origem WhatsApp.


## Regra de modalidade e associação WhatsApp — esclarecimento do gerente (30/12/2026)

- **Delivery:** entrega residencial; taxa de entrega aplicável conforme a regra comercial.
- **Retirada:** cliente busca no estabelecimento; não cobra taxa de entrega.
- **Consumo no local:** cliente consome no salão; não cobra taxa de entrega.
- A modalidade deve aparecer claramente no ticket impresso. A cozinha interpreta a modalidade e decide a forma adequada de preparar, embalar ou servir cada item. Não criar configuração de embalagem/apresentação por produto nem duplicar cadastro para esse fim.
- A associação de pedido WhatsApp a uma mesa fica restrita a pedidos originalmente de **retirada** ou **consumo no local**. Pedidos originalmente de **delivery residencial** não podem ser convertidos em comanda de salão; devem continuar no fluxo de entrega, com endereço e taxa preservados.
- Migration criada na branch: `202612300002_restrict_whatsapp_table_attachment_to_local_fulfillment.sql`. Ela restringe a allowlist do backend a `pickup` e `dine_in`; não foi aplicada em produção.
- Teste automatizado de contrato da migration adicionado. A execução de CI ainda é necessária para confirmar.
- Decisão final do gerente: não haverá configuração por produto para embalagem/apresentação. O ticket deve identificar **ENTREGA**, **RETIRADA** ou **CONSUMO NO LOCAL**; a cozinha interpreta e executa a apresentação adequada. A taxa de entrega é exclusiva de entrega residencial.


## Tickets de cozinha e avisos de cancelamento

- Enviar novos itens da mesa gera ticket com `CONSUMO NO LOCAL`.
- Cancelar um item já enviado gera aviso de cozinha com `CONSUMO NO LOCAL`, itens e motivo.
- Cancelar a comanda inteira gera um único aviso com `CONSUMO NO LOCAL` e todos os itens enviados.
- Itens ainda não enviados não geram aviso de cancelamento à cozinha.
- Pedidos delivery manuais e WhatsApp identificam `ENTREGA`; retirada WhatsApp identifica `RETIRADA`.
