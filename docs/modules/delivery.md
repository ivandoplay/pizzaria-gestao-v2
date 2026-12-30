# MÓDULO: Delivery (T-017)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P2

---

## 1. Responsabilidade Real

Gerenciar pedidos de delivery: criação de pedidos de entrega, atribuição de motoristas, rastreamento de status (confirmed, out, delivered, failed), cálculo de taxa de entrega por zona, confirmação de pagamento na entrega, controle de troco.

---

## 2. Arquivos Envolvidos

| Arquivo | Funções/Elementos | Responsabilidade |
|---------|------------------|-----------------|
| `core.js` | `change()` cases `delivery` (51), `dispatch` (52), `delivered` (53), `remit` (54), `failed` (56) | Regras de negócio de delivery |
| `supabase/migrations/202612250001_initial.sql` | Tabelas `pf_orders` (channel='delivery'), `pf_zones` | Esquema de pedidos de delivery e zonas |
| `app.js` | `view()` case `delivery` (linha 190-191) | Interface de delivery, lista de pedidos, confirmação |
| `server/integrations.js` | `prepareOrder()` (linha 22) | Preparação de pedido de delivery (duplica core.js) |
| `supabase/functions/_shared/cart.js` | `quote()` (linha 251), `render()` (linha 259), `missing()` (linha 312) | Cálculo de taxa, resumo do pedido, campos faltantes |

---

## 3. Entradas e Saídas

### Entradas (via `change()` em core.js)
| Ação | Parâmetros | Papel |
|------|-----------|-------|
| `delivery` | customer, address, zone, method, items[] | admin, cash |
| `dispatch` | id, driver | admin, cash |
| `delivered` | id, method, received | driver |
| `remit` | id | admin |
| `failed` | id, reason | driver |

### Saídas
- Pedido de delivery em `pf_orders` (channel='delivery')
- Motorista atribuído
- Status atualizado (confirmed → out → delivered/failed)
- Pagamento registrado em `pf_payments`
- Repasse de dinheiro do motorista

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Zona deve existir e estar ativa | `core.js:51` | Validação de zona |
| Cliente e endereço obrigatórios | `core.js:51` | Validação de dados |
| Forma de pagamento obrigatória | `core.js:51` | Pix, Dinheiro ou Cartão |
| Máximo 30 itens por pedido | `core.js:51` | Limite de itens |
| Estoque reservado ao criar delivery | `core.js:51` | Decrementa estoque |
| Só motorista ativo pode fazer entrega | `core.js:52` | Verifica `role==='driver' && active` |
| Só pode despachar pedido confirmed ou failed | `core.js:52` | Validação de status |
| Motorista só pode entregar seu próprio pedido | `core.js:53` | Verifica `d.driver===actor.id` |
| Pagamento na entrega: valor recebido >= total | `core.js:53` | Validação de recebimento |
| Troco calculado automaticamente | `core.js:53` | `change = received - amount` |
| Repasse só para vendas com dinheiro não repassado | `core.js:54` | Verifica `!remittedAt` |
| Motorista pode marcar como falha com motivo | `core.js:56` | Validação de motivo |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `core.js catalogItem()` | Valida itens do pedido |
| `core.js stock()` | Reserva estoque para delivery |
| `supabase.pf_zones` | Zonas de entrega e taxas |
| `supabase.pf_orders` | Pedidos de delivery |
| `supabase.pf_users` | Motoristas (role='driver') |

---

## 6. Persistência

| Camada | Tabela | Operações |
|--------|--------|-----------|
| Supabase PostgreSQL | `public.pf_orders` | INSERT, UPDATE (status, driver, method, received, change) |
| Supabase PostgreSQL | `public.pf_payments` | INSERT (para delivery) |
| Supabase PostgreSQL | `public.pf_zones` | SELECT (taxa de entrega) |
| Local (demo) | Memória (state.deliveries) | Apenas em memória |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS em pf_orders | driver vê apenas suas entregas (`driver_id=auth.uid()`) |
| RLS em pf_orders | admin, cash veem todos |
| Função de dispatch | require_role('admin','cash') |
| Função de delivered | Apenas driver autenticado |
| Validação de zona | Deve existir em `pf_zones` |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/core.test.js` | `test/` | Testa `change()` incluindo cases `delivery`, `dispatch`, `delivered`, `remit`, `failed` |
| `tests/unit/delivery.test.js` | `tests/unit/` | Criação, taxa, permissões, zona inválida, limite de itens, despacho, entrega, falha e reenvio |
| `tests/unit/delivery.test.js` | `tests/unit/` | Fluxos parciais de ponta a ponta em memória; repasse ainda precisa de cobertura dedicada |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `core.js change("delivery")` | Cria delivery e job de cozinha ("kitchen") |
| `core.js change("delivered")` | Chama `finish()` que cria venda e job de recibo |
| `core.js change("remit")` | Marca venda como repassada |
| `app.js view() delivery` | Interface que chama `change()` via `api()`/`commit()` |

---

## 10. Código Morto / Abandonado

Nenhum identificado neste módulo.

---

## 11. Critérios de Conclusão da Auditoria

- [x] Responsabilidade documentada
- [x] Arquivos envolvidos mapeados
- [x] Entradas e saídas identificadas
- [x] Regras de negócio listadas com evidências
- [x] Dependências registradas
- [x] Persistência documentada
- [x] Segurança analisada
- [x] Testabilidade avaliada (GAPs identificados)
- [x] Pontos de acoplamento mapeados

---

## 12. Achados e correções desta rodada

- **Segurança:** o case `delivery` em `core.js` chamava `createDelivery()` sem passar pela autorização de papel, ao contrário das outras operações. O fluxo agora exige `admin` ou `cash`, com testes negativos para `waiter` e `driver`.
- A criação é transacional na cópia de estado: zona ou item inválido não retorna estado parcialmente reservado. Teste cobre zona inexistente e ausência de reserva de estoque.
- O limite de 30 linhas e o reenvio de uma entrega marcada como falha foram cobertos.
- **Estado anterior da paridade:** o primeiro renderizador extraído era apenas uma lista resumida. A implementação atual foi ampliada e integrada ao router; os gaps restantes concentram-se em testes visuais e validação integrada dos fluxos completos.
- O runtime atual em `app.js` também distingue delivery, retirada e consumo no local; o módulo extraído não modela `fulfillment`, `source`, `requestedChangeFor`, `method`, `reason` nem os estados `cancelled`.

## 13. Recomendações para FASE 4/5

1. Extrair lógica de delivery de `core.js` para `src/domain/delivery.js`
2. Criar testes dedicados para delivery (criação, despacho, entrega, falha, repasse)
3. Criar teste de fluxo completo E2E de delivery
4. Unificar `server/integrations.js prepareOrder()` com `core.js change("delivery")`

## 13. Paridade da interface extraída — em evolução

O renderizador `src/interface/pages/delivery.js` foi ampliado para cobrir:
- Indicadores de confirmados, em entrega e entregues.
- Busca por cliente, endereço, bairro, identificador, modalidade e item.
- Filtro por todos os estados, incluindo cancelados.
- Visibilidade limitada às entregas atribuídas ao entregador autenticado.
- Ações de despacho, confirmação de entrega, falha, recebimento de retirada/consumo e cancelamento presencial conforme papel, modalidade e ambiente.
- Gestão de taxas por bairro para administrador.
- Escape de conteúdo dinâmico em nomes, endereço, itens e bairros.

### Contrato de integração pendente
- `ui.filter` recebe `deliveryFilter`; `ui.search` recebe a busca administrativa atual.
- O campo `deliveryFilter` deve atualizar o filtro no evento `change`; `deliverySearch` deve atualizar a busca no evento `input`.
- Ações emitidas: `delivery`, `dispatch`, `delivered`, `failed`, `pickupPay`, `cancelDelivery`, `zone` e `zoneEdit`.
- O router deve continuar usando os handlers existentes, sem duplicar mutações nem permissões.
- A integração só poderá substituir o runtime quando também cobrir criação do pedido e carrinho, formulários de confirmação/pagamento, estado de carregamento/erro e regressões de caixa, estoque, impressão e relatórios.


## 14. Integração com o runtime — concluída nesta etapa

- `app.js` importa `renderDelivery` de `src/interface/pages/delivery.js`.
- A rota de Delivery usa o renderizador extraído; a tela de criação/edição de pedido continua no fluxo legado `orderView()`, sem reimplementar carrinho.
- Os campos mantêm os IDs `adminSearch` e `deliveryFilter`, conectando-se aos listeners existentes de busca, preservação de cursor e filtro.
- As ações emitidas pelo módulo continuam sendo tratadas pelo listener delegado existente em `app.js`.
- A cobertura de integração verifica a presença do renderizador na rota e os IDs dos listeners.
- A migração não altera handlers de domínio, persistência, pagamentos ou estoque.


## Extração compartilhada do construtor de pedidos — 30/12/2026

- A renderização do catálogo e carrinho de pedidos foi extraída para `src/interface/pages/order-builder.js`.
- O renderizador é compartilhado por salão e delivery; recebe estado, mesa, modalidade, carrinho, filtro e busca.
- Mantém os mesmos IDs e ações delegadas: `backOrder`, `filter`, `addDraft`, `startPizza`, `editDraft`, `removeDraft`, `finishDraft` e `jumpCart`.
- A extração não cria um segundo carrinho nem novos handlers de mutação. Estado, validação de estoque, montagem de pizza, idempotência e envio continuam no runtime central.
- Testes dedicados cobrem filtros, produtos indisponíveis, total, escaping, ações e integração das rotas de salão/delivery.

## Estado e correções adicionais — 30/12/2026

- O renderizador `src/interface/pages/delivery.js` está integrado à rota de Delivery. A criação do pedido continua usando o fluxo/handler central do aplicativo; a extração não substituiu o carrinho.
- A ação `cancelDelivery` no cloud aparece somente para retirada (`pickup`) e consumo local (`dine_in`) em estados `confirmed`/`failed`, conforme a migration `202612290001_dashboard_order_date_and_delivery_cancel_guard.sql`. Entrega por motoboy não pode ser cancelada: deve seguir despacho, falha e nova tentativa. A interface foi corrigida para não oferecer uma ação que o banco rejeitaria.
- Retirada/consumo local com estado `failed` não exibe mais a ação de recebimento, pois o backend `pickupPay` aceita somente `confirmed`.
- Em modo gateway ativo, o botão informa `Novo pedido`; somente o modo demo exibe `Pedido demo`.
- A rota passa o estado `live` ao renderizador, além de `cloudMode`.
- Testes adicionados para cancelamento de delivery, proteção de estados e rótulo do gateway.
- A homologação de cancelamento real ainda depende de ambiente isolado e de conferir o impacto operacional da devolução de estoque; não foi aplicada nenhuma migration nem alterada a produção.


### Decisão operacional — cancelamento de entrega por motoboy (regra aprovada)

- Pedidos de entrega residencial por motoboy (`fulfillment='delivery'`) não podem ser cancelados pelo sistema. Devem seguir o fluxo de despacho, falha e nova tentativa, preservando histórico.
- Retirada (`pickup`) e consumo local (`dine_in`) podem ser cancelados nos estados permitidos pelo backend, exceto quando a origem for WhatsApp.
- Pedidos WhatsApp não podem ser cancelados, independentemente da modalidade. A proteção existe na interface e no backend.
- Qualquer mudança nessa regra exige nova aprovação explícita do gerente.


### Regra de origem do pedido — WhatsApp

- Pedidos com `source='whatsapp'` não podem ser cancelados pela operação de Delivery, inclusive quando a modalidade for retirada ou consumo local. O fluxo conversacional possui confirmações antes de registrar o pedido.
- A interface não apresenta `cancelDelivery` para pedidos WhatsApp.
- A função `private.pf_action` também filtra `source <> 'whatsapp'`, protegendo a regra no backend; ocultar o botão não é a única barreira.
- Pedidos de entrega por motoboy (`fulfillment='delivery'`) continuam sem cancelamento, independentemente da origem.
- A alteração está apenas na branch de desenvolvimento; migration não aplicada em produção.


## Identificação da modalidade no ticket da cozinha

- Delivery criado manualmente pelo painel: ticket inicia com `ENTREGA`.
- Delivery confirmado pelo WhatsApp: ticket identifica `ENTREGA · Endereço:`.
- Retirada pelo WhatsApp: ticket identifica `RETIRADA · BALCÃO`.
- Novos itens enviados de uma comanda de mesa: ticket identifica `CONSUMO NO LOCAL`.
- A cozinha interpreta a modalidade e escolhe a apresentação adequada; não há configuração de embalagem por produto.
