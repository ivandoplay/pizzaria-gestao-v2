# Pizza Flow Engine V2 — arquitetura e critérios operacionais

Status: proposta técnica incremental; não representa uma substituição já implantada do motor.
Baseline verificada: audit-4, 554 testes; audit-5, 557 testes e build aprovados na CI.
Preservar a produção enquanto houver execução do laboratório em andamento.

## Evidências

- Na execução 7cc0e9b4-95f4-44c0-a0fe-80c7228c043a, 25 cenários sem controle de carga produziram 3 aprovações, 22 falhas, 31 cancelamentos de consultas por timeout nos logs do banco e somente 12 relatórios persistidos.
- O 429 ocorreu também em execução com NVIDIA exclusiva e um turno simultâneo. O código HTTP não identifica sozinho se a restrição é RPM, TPM, capacidade, quota ou faturamento.
- O motor possui componentes úteis: core.js, validação de ações com evidência literal, catálogo, carrinho, controles de privacidade e testes. Não descartá-los.
- cart.js concentra rotas e correções sobrepostas. orchestrator.js pode replanejar em múltiplas rodadas; retries e failover amplificam demanda.
- authenticate() carrega pf_snapshot (vendas, estoque, pedidos, etc.) para autorizar cada turno do laboratório. audit-5 introduz autenticação de menor custo com validação de perfil ativo e evita configuração de IA nas gravações.
- A pausa da versão audit-4 é local a uma execução e o pacing de HTTP é local ao turno. Não constituem um gateway distribuído.

## Arquitetura-alvo

1. Entrada: persistir mensagem recebida, deduplicar por identificador do canal e ordenar por cliente. ACK rápido ao webhook. Separar teste e produção.
2. Fila durável: aproveitar Postgres e avaliar PGMQ antes de adicionar Redis, Kafka ou outro serviço. Jobs possuem prazo, status, tentativas, not_before, lease, identificador idempotente e versão do estado.
3. Estado: redutor puro e transições explícitas. Entidades pedido, itens com identificadores estáveis, dados de checkout, revisão, pendências de informação, suporte e encerramento. Não sobrescrever fatos ausentes. Aplicar alterações compatíveis e confirmar atomicamente. Revisões com versão/hash, invalidada após alteração material.
4. Parser local: resolver intenções inequívocas com catálogo ativo, aliases e evidência. Perguntas laterais não descartam pedidos. Mensagem ambígua vai ao interpretador; pergunta direcionada quando necessário.
5. Interpretador: saída estruturada de intenções/ações/evidências, meta inicial de uma chamada para um turno que exige IA. Replanejamento limitado e medido. Sem decisão monetária ou gravação direta pela IA.
6. Executor: validar argumentos, evidência e versão da conversa; calcular valores em centavos, estoque, taxas e troco no servidor. Chaves idempotentes por mensagem e pedido, transações e outbox de mensagens. Não anunciar pedido confirmado antes do commit. Operações de pagamento e impressão não duplicam.
7. Gateway: adaptadores NVIDIA/KILO/OpenRouter; chaveamento por provedor/modelo/escopo de quota; limitação RPM/TPM e concorrência conforme capacidade contratada/medida. Circuit breaker distribuído (closed/open/half-open) com um probe de recuperação, jitter, Retry-After, orçamento de tentativas e deadline. Uma camada possui o retry. Fila e not_before em vez de esperar longamente em uma Edge Function. Reservar capacidade de produção e impedir laboratório de esgotá-la; isolar credenciais/contas de teste quando permitido, sem contornar limites do fornecedor. Respeitar seleção exclusiva de provedor. Sem fallback oculto.
8. Compositor: respostas de operação renderizadas por estado confiável; IA opcional para texto livre/ambíguo. Não inventar prazos, produtos, cardápio enviado, consulta de pedido ou pagamento. Falha técnica não modifica carrinho nem resulta em confirmação.
9. Observabilidade: correlação por execução, cenário, turno, requisição, papel, modelo, status upstream, latência, espera, tentativas, tokens quando disponíveis, motivo classificado, uso de fallback. Não registrar tokens de autenticação, segredos, prompts ou corpos brutos. Classificação heurística do 429 não prova causa contratual.
10. Persistência e recuperação: armazenar cada checkpoint de conversa, não apenas o final. Retomar sem regenerar mensagem já produzida. Encerramento interrompido/expirado visível. Relatórios com estado final e contagem de inconclusivos.

## Três baterias de testes independentes

- Funcional reproduzível: 25 roteiros fixos e variantes, incluindo regressões reais; validadores e persistência. Modelo simulado quando necessário; não reportar isso como cobertura de provedor real.
- IA × IA: manter todos os 25 cenários com transcrições, múltiplas repetições e provedor exclusivo ou cadeia explícita. Resultado funcional separado de indisponibilidade e cobertura efetiva de modelo.
- Carga e caos: 25, 50 e 100 conversas sintéticas com upstream controlado, 429/503/timeouts, duplicação de mensagens, queda do processo, perda de conexão e recuperação. Só aplicar carga real dentro do orçamento permitido; nunca contra produção sem janela/capacidade definida.

## Metas de aceite (propostas, não resultados alcançados)

- 100% da suíte determinística e dos invariantes críticos: zero pedido duplicado, zero preço indevido, zero confirmação sem gravação, zero perda de mensagem ou contexto.
- 25/25 cenários completos em pelo menos 3 rodadas independentes de IA real, com critérios intermediários e revisão de linguagem. Reportar também disponibilidade do provedor; falha externa é inconclusiva e não aprovação.
- 25 conversas concorrentes em teste sintético com recuperação de falhas e 100% de checkpoints e relatórios persistidos; demonstrar resiliência a reinício.
- Medir p50/p95 de latência local e IA; meta inicial sugerida de p95 até 2s para caminho local e 10s para caminho IA quando upstream saudável, a validar com capacidade e ambiente reais. Tempo de fila separado.
- Nenhum dado sensível nos logs; autorização ativa, RLS e integridade do painel. Monitorar por provedor e modelo.
- Regressão visual e móvel, reversão testada e comparação em modo sombra antes do tráfego real.

## Sequência de migração

A. Diagnóstico e contenção: audit-5 acrescenta preflight de uma chamada, metadados sanitizados e autorização leve. Confirmar CI e publicar em janela segura.
B. Extrair redutor, contratos e compositor a partir do comportamento atual; manter compatibilidade e usar testes por transição.
C. Implementar fila/checkpoints/gateway distribuído em ambiente de teste, com orçamento e métricas; aplicar migrações revisadas e RLS. Não alterar a estrutura operacional sem teste e rollback.
D. Replays fixos, IA real e caos, comparar motor antigo e novo em modo sombra sem efeitos duplicados.
E. Ativação progressiva e reversível após critérios de aceite. Não confundir revisão de laboratório com release de atendimento real.

## Referências

- NVIDIA API Catalog FAQ: https://forums.developer.nvidia.com/t/nvidia-nim-faq/300317
- NVIDIA NIM offerings: https://docs.nvidia.com/nim/large-language-models/about-nim-llm/nim-offerings
- Kilo gateway usage/billing: https://github.com/Kilo-Org/kilocode/blob/main/packages/kilo-docs/pages/gateway/usage-and-billing.md
- OpenRouter rate limits: https://openrouter.ai/docs/api_reference/limits
- Supabase limits: https://supabase.com/docs/guides/functions/limits
- Supabase Queues: https://supabase.com/docs/guides/queues
- AWS retry limits: https://docs.aws.amazon.com/wellarchitected/latest/framework/rel05-bp03.html
- Anthropic effective agents: https://www.anthropic.com/research/building-effective-agents
- Anthropic evals: https://www.anthropic.com/research/demystifying-evals-for-ai-agents
