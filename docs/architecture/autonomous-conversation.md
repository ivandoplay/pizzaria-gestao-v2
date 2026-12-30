# Pizza Flow — conversa autônoma e recuperação

## Regra de produto

O atendimento ao cliente é integralmente automatizado. O motor não oferece, solicita nem executa transferência para uma pessoa. A ferramenta `human.request`, a rota de resposta manual e a pausa automática para takeover foram removidas ou bloqueadas.

Uma solicitação explícita por uma pessoa é tratada como uma necessidade de suporte: a IA reconhece o problema, faz perguntas objetivas e tenta resolvê-lo com os recursos disponíveis. Não promete contato humano.

## Contexto conversacional

`context-engine.js` seleciona até sete habilidades contextuais por turno, incluindo:
- respostas curtas e referências como “a segunda”;
- continuidade do carrinho durante perguntas paralelas;
- checkout e confirmação;
- correções e alterações;
- cardápio, preços, entrega, retirada e pagamento;
- recomendações, objeções, horário, áudio e mídia.

O contexto inclui a última pergunta do assistente e o estado do pedido, mas não transforma contexto em autorização para executar ações. Confirmações continuam validadas no servidor.

## Autonomia limitada

`autonomy.js` fornece limites e deduplicação. O runtime permite até oito ciclos de decisão e até 24 ações de ferramenta por turno. Cada ação recebe uma impressão digital estável; repetições são suprimidas e tentativas são limitadas. O modelo pode observar o resultado de uma ferramenta, corrigir o plano e continuar.

Se o provedor ou uma ferramenta falhar, o carrinho é preservado e o cliente recebe uma resposta de recuperação. A falha não cria uma transferência humana nem apaga uma revisão já montada.

## Privacidade

- Nome, endereço, bairro, telefone, e-mail, CEP e outros dados pessoais não são enviados a NVIDIA, Kilo AI ou OpenRouter por padrão.
- Os campos de pedido são capturados localmente quando reconhecíveis. Se a captura local não for segura, o sistema pede apenas o dado que falta.
- NVIDIA, Kilo AI e OpenRouter são provedores conversacionais suportados. Configure um principal e, opcionalmente, um secundário; o fallback só é tentado após falha do principal e respeita a política de privacidade. As variáveis `NVIDIA_PII_APPROVED=true`, `KILO_PII_APPROVED=true` e `OPENROUTER_PII_APPROVED=true` devem ser habilitadas individualmente somente após aprovação contratual e técnica explícita para o respectivo serviço e modelo.
- Groq é exclusivo para transcrição de áudio, nunca para conversa. Áudio não é enviado ao Groq por padrão. `GROQ_PII_APPROVED=true` só deve ser definido quando o tratamento de dados pessoais pelo serviço de transcrição estiver aprovado.
- `PF_SYNTHETIC_TEST_DATA=true` é exclusivo para testes com dados sintéticos; não deve ser usado em produção.

## Persistência e recuperação

As migrations:
- `202612300001_autonomous_conversation_recovery.sql`: libera leases expirados e falhas sem pausar a conversa, apagar o rascunho ou gerar alertas de takeover; bloqueia operações antigas de resposta humana.
- `202612300002_remove_handoff_policy.sql`: remove o limite legado de transferência da política de IA.
- `202612300003_queue_autonomous_recovery.sql`: remove takeover por mensagens manuais e por workers expirados.
- `202612300004_multi_provider_routing.sql`: habilita credenciais seguras e roteamento de NVIDIA, Kilo AI e OpenRouter, preservando Groq apenas para transcrição.

Mensagens externas de saída com resultado incerto não são reenviadas automaticamente, para evitar duplicar uma confirmação ou mensagem que talvez já tenha sido entregue. Uma nova mensagem do cliente permite retomar o atendimento com o estado persistido.

## Estado de publicação

Estas alterações estão preparadas em branch e PR de revisão. As migrations não foram aplicadas em produção e as funções Supabase/Cloudflare não foram publicadas por esta etapa.
