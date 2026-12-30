# Módulo: Impressão

**Branch de auditoria:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** fila compartilhada, renderização administrativa, RPCs Supabase, agente USB e modo laboratório.

## 1. Responsabilidade

Gerenciar trabalhos de impressão gerados por comandas, pré-contas, recibos e pedidos de delivery. O painel acompanha o estado de cada trabalho; o agente USB reivindica trabalhos pendentes e envia o conteúdo ao spooler do Windows.

A confirmação `spooled` significa que o Windows aceitou o trabalho no spooler. Não é uma confirmação de que o papel saiu fisicamente da impressora.

## 2. Arquivos e responsabilidades

| Arquivo | Responsabilidade |
|---|---|
| `app.js` | Roteamento, prévia, impressão manual e solicitação de segunda via |
| `src/interface/pages/print.js` | Renderização da fila, busca, filtros, estados e ações |
| `src/domain/print.js` | Regra local para confirmar um job pendente como manual |
| `core.js` | Compatibilidade e geração de jobs no modo demo/laboratório |
| `supabase/migrations/202612250001_initial.sql` | Tabela, claim e ack iniciais |
| `supabase/migrations/202612250002_cloud_actions.sql` | RPCs protegidas e ação de confirmação manual |
| `supabase/migrations/202612260020_whatsapp_commercial_cart.sql` | Ação de segunda via e snapshot atualizado |
| `server/gateway.js` | Claim/ack do agente no laboratório |
| `print-agent/agent.py` | Agente USB Windows, autenticação e envio ESC/POS |

## 3. Estados e transições

| Estado | Significado | Ação no painel |
|---|---|---|
| `pending` | Aguardando agente | Visualizar; no modo manual, confirmar impressão |
| `claimed` | Reivindicado pelo agente | Visualizar; aguardar resultado |
| `spooled` | Aceito pelo spooler Windows | Visualizar; segunda via na nuvem |
| `uncertain` | Resultado físico incerto ou agente expirado | Conferir papel; segunda via na nuvem |
| `manual` | Operador confirmou manualmente | Visualizar; segunda via na nuvem |

Um job reivindicado há mais de cinco minutos sem confirmação passa para `uncertain`. Ele não volta automaticamente para `pending`, evitando uma reimpressão duplicada sem conferência.

A segunda via cria um novo job, preserva o original e acrescenta o motivo informado pelo operador. Só é aceita para jobs `uncertain`, `spooled` ou `manual`; jobs pendentes ou ainda reivindicados não podem ser duplicados.

## 4. Segurança e permissões

- O painel de fila é disponibilizado a `admin` e `cash`.
- O agente usa um perfil Supabase dedicado com papel `print_agent`; esse perfil não recebe snapshot operacional nem acesso às telas administrativas.
- `pf_print_claim()` e `pf_print_ack()` exigem papel `print_agent`.
- O ack só altera um job reivindicado pelo próprio agente e ainda no estado `claimed`.
- O agente não usa `service_role`; autentica com credenciais próprias e chave publicável.
- No modo laboratório, os endpoints `/agent/claim` e `/agent/ack` exigem `PF_PRINT_TOKEN`.
- Conteúdo dinâmico da fila é escapado antes de entrar no HTML.

## 5. Contrato do snapshot

O snapshot administrativo expõe cada job com `id`, `title`, `kind`, `lines`, `status`, `at` e `detail`. O timestamp público é `at` (derivado de `created_at` no banco); o renderizador aceita também `created_at` para compatibilidade.

## 6. Auditoria da interface modular

O renderizador anterior era incompleto: mostrava somente cartões simples, não tinha busca/filtro, interpolava dados sem escaping e esperava `created_at`, embora o snapshot entregue `at`. Também não preservava as ações de visualizar e solicitar segunda via.

Correções desta etapa:

- Renderizador modular integrado à rota de Impressão.
- Busca por título, ID e tipo, sem diferenciar acentos.
- Filtro para todos os cinco estados conhecidos.
- Ação de visualizar preservada para cada job.
- Segunda via exibida somente no ambiente cloud e para estados permitidos pelo backend.
- Timestamp lido de `at`, com fallback para `created_at`.
- Escaping de ID, título, tipo e estado; data inválida tem fallback legível.
- Filtros e busca continuam usando os listeners globais já existentes em `app.js`.

## 7. Lacunas e limites ainda existentes

- O agente reporta sucesso do spooler, não sensor físico de papel nem confirmação de impressão concluída.
- Não existe reimpressão automática de jobs incertos — comportamento intencional para evitar duplicidade.
- A auditoria de instalação física, driver, corte de papel e codificação ESC/POS depende de uma impressora Windows real; não é coberta por CI.
- O domínio local cobre apenas a confirmação manual; claim/ack e segunda via são responsabilidades do gateway/RPC cloud.

## 8. Critérios de aceite

- [x] Fila apresenta os estados pending, claimed, spooled, uncertain e manual.
- [x] Busca e filtro são preservados na rota modular.
- [x] Prévia continua usando o handler central existente.
- [x] Segunda via continua usando o handler central e respeita os estados permitidos.
- [x] Dados dinâmicos são escapados.
- [x] Timestamp corresponde ao contrato real do snapshot.
- [ ] Homologação física com impressora USB Windows.
- [ ] Regressão completa de salão, delivery, caixa e agente após a integração.

## 9. Modalidade no ticket da cozinha — decisão do gerente (30/12/2026)

- Todo ticket de cozinha deve identificar de forma explícita a modalidade do pedido: **ENTREGA**, **RETIRADA** ou **CONSUMO NO LOCAL**.
- A cozinha usa essa informação para decidir embalagem, preparo e apresentação. Não criar configurações por produto nem duplicar cadastro para controlar recipientes/embalagens.
- A taxa de entrega só se aplica a entrega residencial; retirada e consumo no local não recebem taxa de entrega.
- Critério de aceite: o ticket deve mostrar a modalidade correta em todos os caminhos de criação de pedido, inclusive pedido WhatsApp e pedido associado a mesa, preservando a modalidade original quando relevante.
- Implementação na branch: migration `202612300003_kitchen_ticket_fulfillment_label.sql` atualiza tickets de novos itens do salão (`CONSUMO NO LOCAL`), pedidos WhatsApp (`ENTREGA` / `RETIRADA`) e pedidos de delivery criados manualmente pelo painel (`ENTREGA`). Avisos de cancelamento de item e comanda do salão também identificam `CONSUMO NO LOCAL`. O modo de demonstração prefixa tickets de delivery e salão com a modalidade correspondente.
- Teste de contrato da migration adicionado em `test/orders-origin.test.js`; CI mais recente passou com 453 testes e zero falhas.
- Ainda pendente: validar a migration SQL funcionalmente em ambiente de homologação/transação revertida e conferir a saída em impressora física. Não aplicada em produção.
