# Pizza Flow — reescrita do motor de IA

## Objetivo

Substituir a composição atual de roteadores e motores concorrentes por um único orquestrador conversacional. O modelo deve interpretar cada mensagem considerando o histórico relevante, o estado do atendimento e os dados reais da pizzaria. O servidor continua sendo a autoridade sobre dados, preços, disponibilidade e operações.

Esta reescrita não é uma troca de prompt. É uma mudança de fluxo de controle.

## Diagnóstico do motor atual

O caminho atual passa por várias camadas que podem disputar a interpretação:

- `pizza-flow-whatsapp/index.ts`: decide mídia, áudio, horário, handoff e chama o motor.
- `cart.js`: contém normalizações, detecção de intenções, regras de slots, navegação de catálogo, perguntas factuais, fallback social e montagem de respostas.
- `agent.js`: interpreta operações comerciais com o modelo e valida evidências.
- `conversation.js`: mantém políticas, histórico, respostas factuais, FAQ, atos sociais e filtros de resposta.
- `integrations.js`: contém chamadas de provedores, conversação social separada e detecção por expressões regulares para envio de mídia.

O resultado é uma IA que pode ser chamada tarde demais, depois de vários caminhos determinísticos já terem tomado decisões.

## Arquitetura-alvo

```text
Mensagem WhatsApp
      |
      v
Normalização técnica (texto/áudio/mídia)
      |
      v
Carregamento de contexto confiável
  - histórico recente e resumo
  - carrinho e pergunta pendente
  - catálogo e disponibilidade
  - políticas e FAQ
      |
      v
ORQUESTRADOR ÚNICO (modelo)
  - entende intenção e subintenção
  - resolve referências contextuais
  - decide responder, perguntar ou chamar ferramenta
  - propõe uma ou mais ações estruturadas
      |
      v
Validador determinístico
  - schema e tipos
  - evidência da mensagem
  - catálogo, estoque e preços
  - permissões e estado de pedido
      |
      v
Executor de ferramentas
  - consultar catálogo/FAQ/horários/entrega
  - adicionar/editar/remover itens
  - atualizar dados de checkout
  - solicitar confirmação
  - solicitar atendimento humano
  - enviar mídia
      |
      v
Compositor de resposta
  - usa resultado real das ferramentas
  - mantém tom natural e contexto
  - nunca afirma ação não executada
      |
      v
Persistência e envio WhatsApp
```

## Contrato de decisão do modelo

Cada turno deve produzir um objeto estruturado com:

- `intent`: `conversation | inquiry | order_change | checkout | confirmation | handoff`.
- `reply`: resposta natural ao cliente, quando uma resposta imediata for apropriada.
- `actions`: lista ordenada de chamadas de ferramenta permitidas.
- `clarification`: pergunta objetiva quando faltar informação ou houver ambiguidade.
- `memory_updates`: somente preferências/logística explicitamente fornecidas e permitidas.

O modelo não recebe permissão para escrever diretamente no banco, definir preço, inventar disponibilidade, confirmar pagamento ou declarar pedido registrado.

## Regras de desenho

1. **Um único cérebro por turno.** Conversa social, dúvida factual e pedido passam pelo mesmo orquestrador. Não haverá um segundo motor social acionado só quando o primeiro falhar.
2. **Ferramentas em vez de roteadores paralelos.** O modelo escolhe entre ferramentas com contratos pequenos e explícitos.
3. **Contexto antes de decisão.** A mensagem atual é interpretada junto com a pergunta pendente, carrinho, histórico e opções anteriormente apresentadas.
4. **Estado estruturado é a fonte da verdade.** O texto do histórico ajuda a entender referências, mas não substitui catálogo, carrinho ou banco.
5. **Ações são propostas, nunca presumidas.** O executor valida e retorna o resultado real. A resposta final só pode afirmar o que foi concluído.
6. **Ambiguidade é tratada com uma pergunta.** Não escolher silenciosamente entre produtos, tamanhos, linhas ou interpretações plausíveis.
7. **Múltiplas intenções no mesmo turno.** O modelo pode responder uma dúvida e propor mudanças independentes no carrinho sem perder nenhuma parte da mensagem.
8. **Segurança fora do prompt.** Autorização, validação, confirmação, idempotência, preço e transações permanecem no servidor.
9. **Sem dependência de frases mágicas.** Expressões regulares podem validar formatos e proteger operações, mas não serão o mecanismo primário de entendimento.
10. **Falha explícita.** Se o provedor falhar ou o resultado não passar na validação, preservar o estado e responder com transparência; não fingir que entendeu ou executou.

## Ferramentas previstas

- `catalog.search`: localizar produtos e opções disponíveis.
- `catalog.get_item`: obter detalhes e preços atuais.
- `store.get_hours`: consultar horários cadastrados.
- `delivery.get_coverage`: consultar bairros e taxas.
- `faq.search`: recuperar respostas do treinamento aprovado.
- `cart.add_items`: adicionar um ou mais itens validados.
- `cart.update_item`: editar uma linha identificada.
- `cart.remove_item`: remover uma linha identificada.
- `cart.get_summary`: calcular e renderizar orçamento atual.
- `checkout.set_details`: registrar somente dados explicitamente fornecidos.
- `checkout.request_confirmation`: apresentar resumo e pedir confirmação.
- `orders.confirm`: executar somente após confirmação explícita e validação do servidor.
- `human.request`: interromper automação e encaminhar à equipe.
- `media.send_menu`: enviar a mídia cadastrada quando o modelo identificar que o cliente deseja vê-la.

## Migração em etapas

### Etapa 1 — Contrato e baseline
- Mapear caminhos atuais e dependências.
- Congelar exemplos reais anonimizados como testes de regressão.
- Definir schema de decisão, ferramentas e invariantes.

### Etapa 2 — Orquestrador único
- Implementar chamada única de interpretação para conversa, informação e compra.
- Integrar o contexto de histórico, carrinho, catálogo e pergunta pendente.
- Remover o motor social paralelo como decisor.

### Etapa 3 — Ferramentas e executor
- Migrar operações atuais para ferramentas pequenas.
- Reutilizar validadores e transações existentes.
- Fazer cada ferramenta retornar dados estruturados para o modelo.

### Etapa 4 — Resposta e memória
- Gerar resposta final com base nos resultados reais.
- Manter resumo de contexto controlado e memória com escopo explícito.
- Evitar repetição, perguntas redundantes e perda de contexto.

### Etapa 5 — Testes e rollout
- Testes unitários de cada ferramenta e schema.
- Testes de diálogo multi-turno e mensagens compostas.
- Testes de segurança, idempotência, concorrência e falha do provedor.
- Shadow mode, comparação de decisões e rollout gradual.
- Publicação somente após aprovação dos checks e validação operacional.

## Critérios de aceite

- Uma mensagem coloquial ou inesperada ainda chega ao orquestrador.
- O modelo entende respostas curtas a perguntas anteriores.
- Dúvidas, conversa social e pedidos coexistem sem motores concorrentes.
- Uma mensagem com vários itens e dados de entrega preserva todas as informações.
- Nenhum preço, produto, horário, taxa ou status é inventado.
- Nenhuma ação comercial é executada sem validação do servidor.
- Falha do modelo não destrói nem confirma carrinho.
- O sistema não pergunta novamente dados já fornecidos no contexto atual.
- Todos os testes de regressão passam antes da produção.

## Limites desta fase

Esta branch é de desenvolvimento. Não altera produção, banco de dados ou configurações ativas. A publicação será uma etapa separada, após testes e revisão do fluxo completo.
