# Cérebro estruturado do Pizza Flow

## Objetivo

O Pizza Flow passa a aceitar um pacote de treinamento estruturado, inspirado no Estúdio/Cérebro do Ienvia Novo. O motor seleciona os componentes pertinentes à mensagem atual e os inclui no contexto confiável enviado ao modelo.

O pacote não substitui as regras determinísticas do comércio:
- catálogo, preços, tamanhos, estoque e disponibilidade continuam vindo do banco;
- carrinho, modalidade, taxa, pagamento e confirmação continuam validados pelo motor e pelo banco;
- o cérebro orienta linguagem, raciocínio conversacional e comportamento; não pode autorizar preço, desconto, disponibilidade ou pedido por conta própria.

## Onde configurar

Painel administrativo → IA → Base de conhecimento → campo **Cérebro estruturado (JSON)**.

O conteúdo é salvo em \`pf_config.training.brain_pack\`. O campo antigo \`about\` e as perguntas frequentes continuam funcionando.

## Formato aceito

\`\`\`json
{
  "version": "1.0",
  "contextMode": "intelligent",
  "playbook": "Atenda de forma consultiva, natural e objetiva.",
  "canonical_rules": "Nunca invente preço, prazo, ingrediente ou disponibilidade.",
  "business_facts": {
    "identity": "Pizzaria",
    "positioning": "Atendimento acolhedor e ágil"
  },
  "operational_skills": [
    {
      "id": "recommendation",
      "when": "cliente pede recomendação ou ajuda para escolher",
      "guidance": "Faça uma pergunta útil ou recomende opções ativas do catálogo."
    }
  ],
  "humanization_skills": [
    {
      "id": "empathy",
      "trigger": "cliente frustrado, reclamação ou atraso",
      "goal": "Acolha a situação sem prometer algo que não foi confirmado.",
      "avoid": "Não use frases robóticas nem minimize o problema."
    }
  ],
  "objections": [
    {
      "id": "price",
      "input_pattern": "muito caro, preço alto",
      "response_strategy": "Acolha sem pressionar e apresente alternativa real do catálogo."
    }
  ],
  "personas": [
    {
      "id": "indeciso",
      "name": "Cliente indeciso",
      "signals": "não sei o que escolher, primeira vez, me ajuda",
      "body_md": "Ajude a comparar poucas opções sem decidir pelo cliente."
    }
  ],
  "good_bad_pairs": [
    {
      "id": "natural-price",
      "context": "cliente considera o preço alto",
      "do_not_use": "Não pressione nem invente desconto.",
      "better_response": "Posso te mostrar uma opção mais econômica.",
      "lesson": "Respeite a decisão do cliente."
    }
  ],
  "reference_responses": [
    {
      "id": "greeting",
      "when": "cliente cumprimenta no início",
      "example_input": "Oi, boa noite",
      "behavior": "Responda à saudação e conduza naturalmente."
    }
  ],
  "approved_messages": [
    {
      "id": "welcome",
      "trigger": "saudação inicial",
      "text": "Oi! Boa noite 😊 Como posso te ajudar?"
    }
  ],
  "canonicalCore": {
    "voiceFilters": [
      "Use português brasileiro natural.",
      "Evite repetir a mesma abertura."
    ]
  }
}
\`\`\`

## Compatibilidade com Ienvia Novo

O seletor reconhece nomes em português e inglês usados pelo Estúdio do Ienvia, incluindo:
- \`canonicalCore.playbookMd\`, \`mainPromptMd\` e \`canonicalRulesMd\`;
- \`operationalSkills\` e \`humanizationSkills\`, com \`quando\`, \`gatilho\`, \`objetivo\`, \`evitar\` e \`conteudoMd\`;
- \`objections\` com \`input_pattern\`, \`response_strategy\` e \`avoid\`;
- \`personas\` / \`interlocutorPersonas\`;
- \`goodBadPairs\` e \`referenceResponses\`;
- \`businessFacts\` e \`voiceFilters\`.

## Seleção por turno

No modo inteligente (padrão), são incluídos apenas os itens com gatilhos relevantes:
- até 4 skills operacionais;
- até 3 skills de humanização;
- até 2 objeções;
- até 2 pares bom/ruim;
- até 2 respostas de referência;
- até 1 persona;
- até 2 mensagens aprovadas.

O texto do playbook, as regras canônicas, fatos e filtros de voz são limitados antes de entrar no contexto. Entradas desativadas são ignoradas.

## Limites

O banco limita o pacote total a 48 KB, o playbook e as regras canônicas a 6.000 caracteres cada, e limita a quantidade de itens de cada lista. Não inclua chaves, credenciais, dados pessoais de clientes nem conteúdo que contradiga o catálogo ou as regras de pedido.

## Validação

A suíte \`node --test\` cobre seleção contextual, limites, compatibilidade dos campos do Ienvia e inclusão no contexto do turno. Ainda é necessária homologação com o catálogo e os cenários reais da pizzaria antes de considerar a mudança pronta para produção.
