# Adaptação conversacional Ienvia → Pizza Flow

## Objetivo

Evoluir o contexto entregue ao motor autônomo do Pizza Flow usando conceitos observados no repositório público `ivandoplay/ienvia-novo`, sem copiar o produto, seu fluxo de atendimento genérico ou regras de negócio.

Referência inspecionada: branch `main` do Ienvia Novo, árvore `ba323ee4e90e74ef8c72ebda50a36b8fca6be86f` (30/12/2026).

## O que foi encontrado no Ienvia

- `web/src/lib/ia/estudio.ts`: estrutura dados de mensagens aprovadas, skills operacionais, skills de humanização, objeções, personas, pares bom/ruim e respostas de referência. `selecionarContextoDoTurno` escolhe contexto inteligente a partir da mensagem atual, até três falas recentes, clusters de intenção e pontuação lexical; também oferece modo completo.
- `web/src/lib/ia/instrucoes.ts`: monta instruções em blocos separados para identidade, voz, proteção contra instruções do contato, recursos do negócio e contexto selecionado.
- `web/src/lib/atendente/regras.ts`: normaliza histórico, agrupa mensagens consecutivas da mesma pessoa, identifica mensagens pendentes e prepara anexos.
- `web/src/lib/atendente/atendente.ts`: usa fila/claim de turno, espera por mensagens pendentes, constrói contexto, tenta provedor principal e reservas, valida comandos e só então executa envios.
- `web/src/lib/ia/regras.ts` e `provedores.ts`: separam configuração/ordem de provedores da chamada HTTP. A chamada do provedor não faz retry sozinha; o chamador controla as tentativas.
- `web/src/lib/ia/autonomia.ts` e `instrucoes.ts`: a política de autonomia é explícita e os comandos gerados são interpretados separadamente do texto enviado ao WhatsApp.

### Limites observados

O seletor do Ienvia é principalmente lexical: usa gatilhos e sobreposição de tokens, não uma busca semântica vetorial. O modo inteligente seleciona poucos elementos, mas o playbook central e regras canônicas continuam disponíveis. A seleção melhora organização e foco, mas não substitui validação de domínio nem resolve sozinha ambiguidade.

## Adaptação feita no Pizza Flow

### Novo módulo

`supabase/functions/_shared/context-engine.js`

Exporta `selectConversationContext`, função pura e sem dependências externas. Ela recebe mensagem atual, histórico já normalizado, estado do carrinho e sinais de mídia. Devolve:

- intenção conversacional de alto nível;
- objetivo de resposta;
- estado resumido da conversa;
- última pergunta segura e opções pendentes;
- skills contextuais curtas e selecionadas.

Skills disponíveis cobrem resposta curta, checkout, continuidade do carrinho, alteração, preço, entrega/retirada, pagamento, recomendação, cardápio, correção, áudio, foto, horário, objeção e conversa social.

### Integração

- `orchestrator.js`: injeta o contexto selecionado em `buildTurnContext` e orienta o modelo a usar a última pergunta e opções realmente apresentadas.
- `agent.js`: o planejador de operações legado recebe o mesmo contexto selecionado, evitando duas interpretações contextuais incompatíveis.
- O contexto é orientação, não permissão. A validação existente de schema, evidência literal, catálogo, preço, ferramentas, orçamento e confirmação permanece soberana.
- Histórico é limitado e normalizado. Valores conhecidos de cliente/endereço/bairro são redigidos antes de entrar no contexto.
- A última pergunta armazenada não é mais enviada em bruto dentro do carrinho; somente a versão sanitizada do contexto pode ser apresentada ao modelo.
- A seleção de resposta curta é restrita a confirmações/referências explícitas (por exemplo, “sim”, “pode sim”, “a segunda”). Uma frase curta comum não é automaticamente tratada como resposta afirmativa.

## O que não foi copiado

- Comandos de handoff humano e política de repasse do Ienvia: o Pizza Flow mantém a política operacional e o fluxo de ações já existentes.
- Identidade, personas, regras e templates de outros nichos: não são fatos da pizzaria.
- Editor completo de treinamento e esquema de banco do Ienvia: não criar tabelas ou painel paralelo sem necessidade de produto.
- Fallbacks de Gemini/OpenRouter do Ienvia: não alterar a decisão de provedor do Pizza Flow.
- Motor local, filas de campanhas, QR, CRM e integrações que não pertencem ao atendimento da pizzaria.

## Segurança e continuidade

- O histórico serve apenas à conversa atual; não cria memória permanente de cliente.
- O contexto selecionado não autoriza ação. O modelo continua sujeito à validação do servidor.
- Não reduzir nem contornar os filtros de privacidade.
- O carrinho e os dados de checkout continuam sendo estado confiável do sistema, não texto livre do modelo.
- A confirmação de pedido continua exigindo revisão completa e aprovação explícita em turno posterior.

## Testes

`test/context-engine.test.js` cobre respostas curtas, última pergunta, preço durante carrinho ativo, dados pessoais em perguntas armazenadas, slots de checkout, entrega, pagamento, cardápio, recomendação, áudio/foto, correções, objeções e conversa social.

A suíte completa e a validação das Edge Functions devem estar verdes antes de publicar. A execução de CI é a fonte de verdade; não considerar o módulo homologado apenas por compilar.

## Publicação

O código está na branch de desenvolvimento `feat/ai-autonomous-tool-loop-20261228`. Não integrar à `main` automaticamente. A publicação no Supabase deve incluir o novo arquivo compartilhado nas Edge Functions que importam `orchestrator.js` ou `agent.js`, mantendo o modo de homologação restrito ao número de teste.
