# Auditoria do runtime do WhatsApp — 2026-12-29

## Resumo executivo

O runtime de WhatsApp que está ativo no Supabase não corresponde ao runtime modular mantido no código atual de `main`. A função pública `pizza-flow-whatsapp` está na versão 120 e contém uma implementação legada que espera `telefone` e `mensagem`, enquanto a arquitetura de fila já implantada espera eventos Evolution (`MESSAGES_UPSERT`) e eventos internos de drenagem (`pf.queue.drain`).

A função ativa também não valida o segredo próprio do webhook no código legado. Como `verify_jwt=false`, a autenticação precisa ser implementada pelo próprio handler. O handler modular faz essa validação por comparação segura.

## Evidências verificadas

- Supabase project: `zazwnxzwfnsetkfzbual`.
- Edge Function `pizza-flow-whatsapp`: ACTIVE, versão 120, atualizada em 2026-12-29 12:17:48 UTC.
- A versão 120 lê `telefone`, `mensagem`, `pushName` e `idMensagem`; retorna HTTP 400 quando telefone ou mensagem não existem.
- A versão 120 não contém `pf.queue.drain`, `pf_queue`, `normalizeEvent` nem validação de `WEBHOOK_SECRET`.
- A função está configurada com `verify_jwt=false`; portanto o segredo próprio é requisito de segurança para o webhook público.
- Configuração atual do banco: IA habilitada, modo de teste desabilitado, provedor NVIDIA, modelo `nvidia/nemotron-3.5-super-vl-120b-a12b`.
- Migrations de fila, handoff, scheduler, memória e carrinho estão aplicadas no banco.
- `private.pf_inbox` contém 28 eventos concluídos, sem itens pendentes ou processamento expirado no momento da consulta. `private.pf_outgoing` contém 50 reservas de saída.
- O último evento processado pela fila foi registrado em 2026-12-28 23:46 UTC, com `last_webhook_status=live_fallback`. O último pedido `source=whatsapp` foi criado em 2026-12-28 23:43 UTC; os 19 eventos de mensagem e a única conversa registrada na janela consultada também param em 23:46 UTC. Isso comprova que o fluxo modular funcionou anteriormente, mas não teve processamento confirmado depois da substituição da função ativa.
- Nos logs das últimas 24 horas, a função recebeu 2.739 requisições: 1.778 respostas HTTP 200 e 881 respostas HTTP 400. Os registros recentes mostram POSTs HTTP 400 para a URL do endpoint.
- A fila estava sem itens pendentes, sem leases expirados e sem alertas pendentes. O último retorno registrado de `pg_net` para o scheduler foi em 2026-12-28 23:44 UTC, HTTP 200 com `drained/order_confirmed`. Portanto, os POSTs 400 recentes não são explicados pelo último ciclo conhecido do scheduler; a Evolution é a origem mais provável, mas ainda não confirmada.
- Logs do runtime legado confirmam falhas de consulta à coluna inexistente `pf_products.prices`, tentativa de acesso REST ao schema `private` e referência a `aplicarRegrasDeOuro` não definida.
- Cloudflare Pages tem o projeto `forno-gestao`, ligado ao repositório GitHub, com `uses_functions=false`. A lista de Workers consultada não contém um Worker Pizza Flow. Não há evidência de proxy Cloudflare no caminho do webhook; a documentação configura a Evolution diretamente para a URL da Edge Function Supabase.
- O webhook atualmente registrado na Evolution API foi confirmado por uma leitura GET somente de status, feita sem expor credenciais: está habilitado, aponta para `https://zazwnxzwfnsetkfzbual.supabase.co/functions/v1/pizza-flow-whatsapp`, usa os eventos `MESSAGES_UPSERT` e `SEND_MESSAGE`, `byEvents=false`, `base64=false` e o cabeçalho Authorization corresponde ao segredo guardado no Vault.
- A Evolution é, portanto, a origem configurada para entregar eventos nesse endpoint. O formato de evento que ela envia é incompatível com o parser legado ativo, que exige `telefone` e `mensagem`; isso explica os HTTP 400 observados. O scheduler não explica esses POSTs recentes: a fila estava vazia e o último retorno registrado do `pg_net` foi um drain bem-sucedido em 2026-12-28 23:44 UTC.

## Alteração feita na branch de desenvolvimento

Commit: `e3694534ad2c660ed92960c161b6ecde6c9da755`

Arquivo: `supabase/functions/pizza-flow-whatsapp/index.ts`

- Substituída a implementação legada pela estrutura modular já usada em `main`.
- Restaurada validação do segredo via `Authorization: Bearer` ou `X-PF-Webhook-Secret`.
- Restaurado tratamento de `MESSAGES_UPSERT`, eventos de saída, deduplicação, fila, drenagem, processamento conversacional, áudio via Groq e envio pela Evolution.
- Mantida a NVIDIA como único provedor de raciocínio.
- Nenhum deploy da Edge Function foi feito.

Commit adicional de CI: `c788fc2780d725e44452cac9980f4a21b6120dd2`

- Adicionada etapa de Deno para verificar as Edge Functions Supabase no workflow de validação. A verificação Deno foi inicialmente ampla demais e apontou problemas de tipagem preexistentes nas funções administrativas, no avaliador e no simulador. O workflow foi restringido ao entrypoint do WhatsApp. Após corrigir as tipagens do handler e dos callbacks de envio, o Deno check passou no commit `0a506b0cfb037d7b9f8e3c3da2055a40d78c07a2`. No commit `71a8ed67e9ad7ad6e346e0cc816886137c599aba`, Deno check, testes Deno do webhook, testes unitários, suíte completa, build do painel, Pizza Flow CI e Pizza Flow validation concluíram com sucesso.

## Testes de integração não destrutivos

- Foram executados testes sintéticos no banco dentro de `BEGIN ... ROLLBACK`: `pf_queue.enqueue` retornou `queued`, `pf_queue.claim` retornou `ready` com o evento sintético, `pf_queue.complete` retornou `ok=true` e `pf_service_event('begin')` retornou `ready` com carrinho vazio.
- Teste adicional de idempotência também passou: primeiro enqueue `queued`, repetição `duplicate`, primeiro `pf_service_event('begin')` `ready` e repetição `duplicate`; a conclusão `uncertain` foi aceita pela fila sem replay automático.
- As transações foram revertidas; nenhum evento, conversa ou pedido de teste permaneceu no banco.
- Testes Deno cobrem normalização de mensagens recebidas, descarte de mensagens próprias/grupos, identificação de áudio, reserva/registro de saída e bloqueio de envio quando a conversa não está liberada.

## Estado de segurança e publicação

- Nenhuma função de produção foi substituída.
- Nenhuma migration foi aplicada durante esta auditoria.
- Nenhuma alteração foi feita na configuração ou no webhook da Evolution.
- A política atual do banco confirma `ai_policy.memory=false`, preservando a decisão de não compartilhar memória entre pedidos.
- Nenhuma alteração foi publicada na branch `main`.
- Atualização de 30/12/2026: o PR #42 foi fechado sem merge; a branch foi preservada. A divergência com `main` continua exigindo reconciliação antes de qualquer nova proposta de integração.

## Próximos passos obrigatórios

1. Verificação Deno do endpoint concluída com sucesso; manter essa etapa no CI.
2. Auditar compatibilidade do handler modular com os módulos atuais da branch e com as funções SQL já aplicadas.
3. Completar testes sintéticos de falha de provedor, confirmação e retomada sem disparar mensagens reais.
4. Webhook da Evolution confirmado em leitura somente de status; manter sua configuração atual.
5. Preparar homologação isolada e um plano de rollback.
6. Só depois de homologação e autorização explícita planejar a substituição da função ativa.


## Evolução da camada de provedores — 2026-12-29

Decisão aprovada pelo coordenador: permitir um motor principal e um motor secundário opcional, selecionáveis no painel entre NVIDIA, OpenRouter e Kilo AI. NVIDIA permanece como padrão inicial. Groq continua restrito à transcrição de áudio.

Implementação preparada na branch de desenvolvimento:
- Aba própria **Motores** dentro de WhatsApp e IA, com seleção de motor principal/secundário e cartões individuais para configurar modelos e testar cada provedor.
- Configuração bloqueada enquanto a IA estiver ligada; após salvar, o administrador precisa testar os provedores e reativar o atendimento.
- Campos de chaves e modelos OpenRouter/Kilo adicionados à configuração protegida.
- API administrativa passa a permitir consulta de modelos e teste de conexão para NVIDIA, OpenRouter e Kilo.
- Snapshot administrativo retorna somente estado de chave configurada e IDs de modelos; não expõe chaves. Testes e rastros registram o modelo concreto retornado pelo gateway, sem expor prompts ou segredos.
- Migration `202612290004_ai_provider_failover.sql` amplia o Vault, as validações de provedor e os metadados seguros do snapshot.
- OpenRouter usa `openrouter/free`; Kilo usa `kilo-auto/free`, ambos com `data_collection=deny`, `zdr=true`, `require_parameters=true` e `allow_fallbacks=false`.
- O failover é sequencial e limitado ao secundário escolhido, com timeouts próprios por provedor. Se não houver rota compatível com privacidade e saída estruturada, a tentativa falha sem relaxar os filtros.
- Adicionado teste de failover NVIDIA → OpenRouter, além dos testes existentes de filtros de privacidade e aliases gratuitos.

## Estado desta alteração

- Alterações somente na branch `feat/ai-autonomous-tool-loop-20261228`.
- Nenhuma migration aplicada ao Supabase de produção.
- Nenhuma chave OpenRouter ou Kilo foi cadastrada.
- Nenhum teste real foi executado contra os gateways; os testes de integração usam respostas simuladas.
- Aguardando CI da branch e revisão estática da migration antes de considerar a camada pronta para homologação.
- A função ativa de produção e o webhook Evolution permanecem intocados.

## Limitação importante

Os totais de HTTP 200/400 identificam respostas da Edge Function, mas não identificam por si só a origem de cada chamada. Não atribuir automaticamente todos os HTTP 400 à Evolution nem ao scheduler. A configuração atual do webhook precisa ser confirmada pela Evolution API.
