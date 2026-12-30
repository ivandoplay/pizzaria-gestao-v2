# Auditoria do módulo — WhatsApp e IA

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** webhook Evolution, fila de entrada/saída, motor conversacional, provedores, ferramentas, privacidade e painel.

## Comportamento técnico observado

- Evolution API envia eventos diretamente para a Supabase Edge Function `pizza-flow-whatsapp`.
- O handler valida segredo próprio, instância, normaliza eventos, enfileira, deduplica e drena eventos.
- Mensagens de saída são reconhecidas para evitar loop.
- Groq é usado somente para transcrição de áudio.
- O motor de raciocínio tem adaptadores NVIDIA, OpenRouter e Kilo AI.
- `providerOrder` retorna um principal e, opcionalmente, um secundário; a tentativa é sequencial.
- OpenRouter/Kilo recebem filtros `data_collection: deny`, `zdr: true`, `require_parameters: true` e `allow_fallbacks: false`.
- Contexto inclui apenas dados do pedido atual e histórico limitado; detalhes pessoais antigos são sanitizados antes de compor o histórico.
- A confirmação do pedido é validada no servidor; o modelo não pode confirmar apenas por texto.
- O carrinho é preservado quando o provedor falha ou o limite de ferramentas é atingido.
- O scheduler e a fila persistente são responsáveis por recuperar eventos e mensagens pendentes.

## Decisões de produto registradas

- NVIDIA é o motor principal inicial.
- Um único motor secundário pode ser escolhido entre OpenRouter e Kilo.
- Groq permanece apenas para transcrição.
- Não compartilhar memória entre pedidos.
- Não relaxar filtros de privacidade para conseguir uma resposta gratuita.
- A IA deve operar como agente autônomo, usando ferramentas e observando resultados, não como chatbot rígido.

## Divergência que exige validação do coordenador

A diretriz de produto diz que o atendimento deve ser 100% automatizado e não deve transferir a conversa para uma pessoa. O código tem proteções que ignoram `human.request` e `dialogueOutcome` retorna `handoff:false`, mas o esquema do orquestrador ainda declara `humanHandoffAvailable:true`, permite a intenção `handoff` e a interface conta conversas pausadas como “Em atendimento humano”.

Não alterar esse comportamento sem confirmação do coordenador. A decisão precisa distinguir:
- pausa manual da IA pelo administrador;
- pedido do cliente para falar com uma pessoa;
- transferência automática para atendente.

## Pendências de validação

1. Confirmar a regra final de pausa e eventual atendimento humano.
2. Verificar com documentação atual dos provedores que filtros de privacidade e roteadores gratuitos são efetivamente suportados e aplicados. A documentação atual do OpenRouter confirma `data_collection: deny`, `zdr: true`, `require_parameters: true` e `allow_fallbacks: false`; porém, ZDR por requisição ainda pode admitir endpoints de Safety Retention, a menos que a conta/guardrail esteja em ZDR-only. A documentação oficial do Kilo alerta que `kilo-auto/free` pode rotear para provedores que registram prompts e respostas; não enviar dados pessoais/confidenciais por essa rota sem comprovação de que os filtros resultaram em uma rota ZDR compatível.
3. Testar principal indisponível → secundário; ambos indisponíveis; erro de esquema; timeout; limite de ferramentas; e nenhuma confirmação indevida.
4. Testar áudio, texto, imagem de cardápio, eventos de saída e mensagens duplicadas.
5. Verificar que logs não contêm telefone, endereço, mensagens ou conteúdo integral de prompt/resposta.
6. Validar fila, lease, idempotência e recuperação após falha.
7. Preservar a experiência conversacional aprovada; alterações de estilo, autonomia ou política devem passar pelo coordenador.
8. A Edge Function ativa de produção não deve ser substituída sem autorização explícita.

## Critérios de aceite

- [x] Webhook valida segredo e instância.
- [x] Entrada/saída usa fila e deduplicação.
- [x] Groq é restrito a transcrição.
- [x] Principal/secundário são executados em sequência.
- [x] Privacidade é fail-closed para roteadores gratuitos.
- [x] Confirmação final é validada pelo servidor.
- [x] Falhas preservam o carrinho.
- [ ] Política de pausa/handoff confirmada pelo coordenador; decisão de produto reservada para revisão antes de qualquer mudança.
- [ ] Privacidade dos provedores revisada por documentação; falta revalidar condições de roteamento gratuito em uma janela de smoke test sem PII.
- [ ] Smoke test real dos provedores executado sem PII.
- [ ] Edge Function requer smoke test cloud e autorização específica antes da publicação.


## Referências oficiais de privacidade (consultadas em 2026-12-30)

- OpenRouter Provider Routing: https://openrouter.ai/docs/guides/routing/provider-selection
- OpenRouter Data Collection: https://openrouter.ai/docs/guides/privacy/data-collection
- OpenRouter Provider Logging: https://openrouter.ai/docs/guides/privacy/provider-logging
- Kilo Auto Free: https://kilo.ai/docs/getting-started/using-kilo-for-free
- Kilo Gateway API: https://kilo.ai/docs/gateway/api-reference


## Correção de autenticação do webhook — 2026-12-30

- A análise dos registros do gateway identificou rejeições HTTP 400 com `request.sb.apikey.authorization.error=invalid` na função ativa. A configuração antiga enviava o segredo próprio do webhook no cabeçalho `Authorization`, que o gateway tentava interpretar como credencial Supabase.
- A configuração preparada na branch passa a enviar a chave pública Supabase no cabeçalho `apikey` e o segredo exclusivo no cabeçalho `x-pf-webhook-secret`. O handler valida o segredo próprio depois que o gateway aceita a chave pública. Não há segredo administrativo/service_role no webhook.
- A configuração de Evolution é por instância e usa headers customizados suportados pela API; o código lê a configuração existente, só altera a instância exclusiva Pizza Flow e confirma o resultado após salvar.
- Teste automatizado atualizado para exigir ambos os cabeçalhos e rejeitar uma configuração com Authorization customizado.
- Ainda depende de publicar a Edge Function e aplicar a configuração na Evolution após homologação; nenhuma dessas ações foi executada nesta etapa.


## Runbook de release do webhook corrigido

1. Confirmar que a IA está desativada (`settings.enabled=false`) e que existe backup operacional da configuração atual da Evolution.
2. Publicar, somente após aprovação explícita, `pizza-flow-whatsapp` e `pizza-flow-admin` da mesma revisão. A primeira valida `x-pf-webhook-secret`; a segunda configura e verifica os headers da Evolution.
3. Confirmar que `SUPABASE_ANON_KEY` está disponível no ambiente da Edge Function. A chave pública segue no header `apikey`; `SUPABASE_SERVICE_ROLE_KEY` nunca é enviado à Evolution.
4. Pela operação administrativa autenticada, configurar o webhook da instância exclusiva `pizzaflow`. A rotina deve ler antes, preservar destino externo, salvar `apikey` + `x-pf-webhook-secret` e reler para confirmar `verified=true`.
5. Com `test_mode=true` e um número de teste autorizado, enviar uma mensagem sintética, verificar HTTP 200, deduplicação, fila, resposta e ausência de pedido real/ impressão.
6. Conferir os logs do gateway: desaparecimento de `apikey.authorization.error=invalid`, ausência de 401/400 do webhook e processamento concluído no inbox.
7. Somente após homologação e autorização, sair do modo de teste e habilitar o atendimento real.

**Não executar a sequência em produção sem autorização específica.** A mudança é coordenada porque a versão antiga não valida o segredo próprio e a nova depende dos dois headers corretos.

## Gate de privacidade de IA implementado — 2026-12-30

- O contexto enviado aos modelos não inclui mais os valores armazenados de nome, endereço ou bairro do cliente: carrinho e planner enviam apenas indicadores `hasCustomer`, `hasAddress` e `hasZone`. O contexto legado do rascunho também envia apenas indicadores e itens. O helper `safeCartContext` tem teste de regressão que comprova a ausência desses valores no payload.
- O histórico recente mantém a fronteira de pedido concluído e redige identificadores/contatos/endereço, incluindo respostas curtas dadas após uma pergunta explícita de identificação. Observações de item com conteúdo pessoal/sensível também acionam o bloqueio.
- A detecção determinística examina a mensagem atual, respostas a perguntas explícitas de identidade e observações enviadas ao modelo. Abrange padrões comuns de nome, endereço, telefone brasileiro, CPF/CNPJ, e-mail, CEP e termos de saúde/alergia.
- NVIDIA (endpoint público atual) e Kilo Auto Free não recebem mensagens identificadas como pessoais. Os parâmetros específicos de privacidade do OpenRouter não são enviados ao Kilo, para não sugerir uma garantia que o gateway não oferece.
- OpenRouter só pode receber conteúdo identificado como pessoal quando `OPENROUTER_ZDR_ONLY=true`. Nessa rota a requisição também envia `data_collection: "deny"`, `zdr: true`, `require_parameters: true` e `allow_fallbacks: false`. O segredo deve ser habilitado somente depois de confirmar ZDR-only na conta OpenRouter; `zdr:true` isoladamente não comprova essa condição.
- Groq continua restrito à transcrição de áudio e só transcreve quando `GROQ_ZDR_ONLY=true`. Sem confirmação de ZDR, o áudio é recusado para transcrição e o fluxo pede que o cliente envie a mensagem em texto.
- `OPENROUTER_ZDR_ONLY` e `GROQ_ZDR_ONLY` são lidos do ambiente da Edge Function e assumem `false` por padrão. Nenhum desses segredos foi configurado no projeto principal nesta etapa. Portanto, rotas sensíveis permanecem bloqueadas até a confirmação das configurações dos provedores.
- `PF_SYNTHETIC_TEST_DATA` existe somente como autorização explícita para fixtures sintéticas dos testes; não é incluído pela configuração de produção da Edge Function.
- Limite importante: a detecção por padrões é uma camada determinística de redução de risco, não um classificador DLP completo. Não afirmar que reconhece toda forma possível de dado pessoal. A proteção adicional é não incluir dados persistidos desnecessários no prompt e exigir rota ZDR-only para conteúdo reconhecido como pessoal.
- Testes de privacidade cobrem detecção, bloqueio pré-rede para NVIDIA/Kilo, OpenRouter sem ZDR-only e bloqueio de transcrição Groq sem ZDR.
- CI no head `acd62803ab0a238529701f8329234714cff26756`: 64 testes unitários e 480 testes completos passaram, sem falhas; type-check Deno, webhook, build estático e isolamento do preview também passaram.
- Nenhuma Edge Function foi publicada. `pizza-flow-whatsapp` em produção permanece na versão 120; nenhuma configuração Evolution foi alterada.

## Endurecimento do segredo do webhook — 2026-12-30

- O handler agora aceita exclusivamente `x-pf-webhook-secret` para validar o segredo próprio do webhook; não interpreta mais `Authorization: Bearer` como segredo alternativo.
- Isso evita que uma configuração antiga de Evolution coloque o segredo próprio no cabeçalho `Authorization`, onde o gateway Supabase pode tentar interpretá-lo como chave de API.
- O teste de regressão do webhook foi atualizado para enviar `apikey` pública e `x-pf-webhook-secret` separados.
- A configuração Evolution preparada na branch já grava esses dois headers e verifica que não exista `Authorization` customizado.
- Alteração feita somente na branch de desenvolvimento. Nenhuma Edge Function foi publicada e nenhuma configuração Evolution foi alterada.


## Reauditoria dos registros de produção — 2026-12-30 18:40 UTC

- A consulta de `function_edge_logs` identificou 940 rejeições HTTP 400 em 24 horas para `pizza-flow-whatsapp` versão 120, todas com `request.sb.apikey.authorization.error=invalid`, um único IP de origem e user-agent `axios/1.13.2`.
- O cabeçalho de autorização recebido apresenta o mesmo prefixo em todas as rejeições; isso é consistente com a hipótese já documentada de que o segredo próprio do webhook está sendo enviado em `Authorization` e interpretado pelo gateway como chave Supabase inválida. O valor integral da credencial não é registrado nem reproduzido.
- As últimas mensagens de runtime da versão 120 ainda registram os erros antigos de coluna `pf_products.prices` inexistente e `aplicarRegrasDeOuro` indefinida. Esses erros foram vistos pela última vez em 2026-12-29 21:42 UTC; as rejeições atuais ocorrem antes de o handler executar.
- A correção preparada na branch separa `apikey` pública e `x-pf-webhook-secret`, e o handler agora aceita somente o cabeçalho dedicado. Ela exige publicação coordenada de `pizza-flow-whatsapp` e `pizza-flow-admin`, seguida de configuração verificada na instância Evolution exclusiva.
- Bloqueio operacional: não publicar nem alterar a configuração Evolution sem autorização explícita. A versão ativa permanece 120; não há evidência de que a correção tenha chegado à produção.


## Publicação controlada e smoke test — 2026-12-30 18:57 UTC

- A IA foi desativada em `private.pf_config.enabled=false` antes da homologação; `test_mode=false` foi preservado. A leitura pós-alteração confirmou `enabled=false`.
- A configuração da instância Evolution exclusiva `pizzaflow` foi atualizada somente após confirmar que o webhook existente já apontava para a URL exata do Pizza Flow, estava habilitado, usava somente os eventos `MESSAGES_UPSERT` e `SEND_MESSAGE`, e não possuía eventos extras.
- A Evolution confirmou a atualização HTTP 201. Leitura posterior confirmou URL correta, eventos esperados, `apikey` pública Supabase e `x-pf-webhook-secret` correspondentes; nenhum cabeçalho `Authorization` customizado permaneceu.
- Edge Function `pizza-flow-whatsapp` publicada como versão 121 e `pizza-flow-admin` como versão 39, ambas ACTIVE e mantendo `verify_jwt=false` como no ambiente anterior. O código foi enviado a partir da branch `feat/ai-autonomous-tool-loop-20261228`, incluindo os módulos compartilhados.
- Smoke test sintético enviado diretamente ao endpoint publicado retornou HTTP 200 com status `disabled`, como esperado enquanto a IA permanece desligada. A consulta confirmou zero eventos persistidos para o identificador sintético; nenhum pedido foi criado e nenhuma mensagem foi enviada a cliente.
- Logs do Supabase confirmaram execuções na versão 121 com HTTP 200 e sem erro de autenticação da API key. Os registros 400 da versão 120 cessaram após a troca dos headers e publicação.
- CI do commit `55ecad19cb9946c16c6eb5b15fcbd1fff44dadd2`: `Pizza Flow validation` e `Pizza Flow CI` concluídos com sucesso; type-check Deno, testes do webhook, testes unitários, suíte completa, build estático e isolamento do preview passaram.
- Limite da homologação: ainda não foi feito pedido real, conversa real de cliente, teste de provedor NVIDIA em produção nem confirmação de resposta real no WhatsApp. A IA continua desligada intencionalmente até esses testes controlados e a homologação de ponta a ponta.
- O frontend Cloudflare não foi publicado nesta etapa. Nenhum merge foi feito e a branch continua divergente de `main` (773 commits à frente, 4 atrás); integração de código permanece uma etapa separada.


## Recuperação do roteamento administrativo e ações de delivery — 2026-12-30

- Auditoria do banco identificou que `private.pf_action` referenciava helpers ausentes para alternar IA, pausar conversa, despachar entrega, confirmar entrega, registrar falha e receber retirada/consumo local. Isso fazia essas ações administrativas falharem mesmo com o restante da função disponível.
- Migrations `202612300007_restore_ai_control_helpers.sql` e `202612300008_restore_delivery_action_helpers.sql` foram aplicadas no projeto principal. O toggle da IA agora preserva as validações de configuração Evolution, segredo, provedor/modelo principal e fallback antes de permitir ativação.
- Helpers de entrega restaurados: despacho só para fulfillment delivery, driver ativo e caixa aberto; confirmação de entrega valida pagamento, recebimento e motorista atribuído; falha preserva atribuição para redispatch; retirada e consumo local recebem sem taxa residencial e podem emitir comprovante.
- Teste SQL completo em transação revertida passou: ligar/desligar IA, pausar/retomar conversa, despachar, marcar falha, redispatch, confirmar pagamento de entrega, receber retirada e consumo local. Após rollback, nenhum pedido, pagamento, impressão, auditoria ou requisição sintética persistiu.
- Verificação posterior confirmou todos os helpers referenciados por `private.pf_action` presentes, IA desligada e conversa de teste sem pausa residual.
- O banco principal agora registra 58 migrations. Nenhum novo projeto, branch de banco ou compute foi criado.

- Avaliação sintética interna do motor NVIDIA: um turno em `pizza-flow-eval` respondeu HTTP 200 do provedor e retornou `modelUsed=true`, adicionando corretamente uma pizza média de calabresa ao carrinho de simulação e perguntando a modalidade. Nenhuma chamada Evolution de saída, pedido ou dado pessoal foi envolvido.


## Homologação isolada por remetente — 2026-12-30

- Modo de homologação agora exige allowlist explícita em `pf_config.test_numbers`; se a lista estiver vazia ou o remetente não corresponder, a mensagem é bloqueada antes de entrar na fila.
- O número autorizado para esta sessão foi configurado fora do código-fonte. O valor integral não é registrado nesta documentação.
- Edge Function `pizza-flow-whatsapp` publicada na versão 123. `enabled=true`, `test_mode=true`; pedidos reais permanecem bloqueados pelo fluxo de homologação.
- Teste sintético de remetente não autorizado retornou HTTP 200 com status `test_sender_blocked`, sem envio de resposta nem criação de pedido.
- CI e validação GitHub passaram no commit `8b0eaf6678ee6ddd407e2d44f39b77afadd48aa7`. O teste com o remetente autorizado ainda depende da mensagem enviada pelo usuário.
