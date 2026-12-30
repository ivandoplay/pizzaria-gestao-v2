# Auditoria de paridade — WhatsApp e IA

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Estado:** runtime atual preservado; renderizador extraído ainda é apenas um esqueleto e não deve ser integrado.

## Runtime em uso

A interface operacional está em `whatsappView()` dentro de `app.js`. Ela contém sete áreas de trabalho:

1. Visão geral
2. Conversas
3. Galeria e cardápio
4. Personalidade
5. Conexões
6. Motores
7. Laboratório

Também possui:
- status de automação e ambiente (homologação/produção);
- status separado da conexão WhatsApp/Evolution;
- contatos e conversas pausadas;
- simulação de conversa;
- pausa/retomada por contato e resposta humana;
- configuração de nome, tom, boas-vindas, instruções, política e base de conhecimento;
- conexão Evolution, webhook, diagnóstico e credenciais;
- configuração NVIDIA/OpenRouter/Kilo, modelos, teste de conexão e roteamento principal/secundário;
- comparação de modelos e diagnósticos.

## Renderizador extraído

`src/interface/pages/whatsapp.js` ainda não tem paridade:

- apresenta somente um cabeçalho, quatro KPIs e um cartão de ligar/pausar;
- usa `state.settings.enabled`, enquanto o runtime usa o estado operacional `aiEnabled`;
- lê `state.conversations`, enquanto a interface atual usa `s.contacts`;
- não possui as sete áreas de navegação;
- não mostra estado/ambiente do WhatsApp, conexão Evolution ou último evento;
- não apresenta configuração de motores, modelos, fallback, galeria, personalidade, laboratório ou diagnósticos;
- não preserva ações e contratos da interface atual.

A integração deste módulo agora removeria grande parte da interface operacional. **Não integrar nem substituir `whatsappView()` nesta etapa.**

## Restrições já aprovadas pelo gerente

- Provedores de raciocínio disponíveis: NVIDIA, OpenRouter e Kilo AI.
- Um motor principal e um secundário opcional; failover sequencial.
- NVIDIA como principal inicial; escolha do secundário configurável.
- Groq restrito à transcrição de áudio.
- Sem memória entre pedidos; contexto do pedido atual permitido.
- Dados pessoais não podem ser enviados a rotas gratuitas sem garantias de privacidade adequadas.
- Não confirmar pedido apenas com resposta da IA; regras de preço, estoque, carrinho e confirmação permanecem no servidor.
- Não alterar o comportamento conversacional atual sem homologação e aprovação do gerente.

## Decisões de produto que precisam ser confirmadas

Existe uma divergência entre decisões anteriores e o runtime atual:
- uma decisão anterior definiu atendimento 100% automatizado, sem handoff humano;
- o runtime atual possui pausa por contato, resposta humana e controles de intervenção;
- a política de IA também mantém o campo `handoff_after`.

Antes de alterar esses controles, confirmar se a regra final é:
1. nenhuma transferência automática, mas intervenção manual administrativa permitida; ou
2. atendimento totalmente automatizado, sem intervenção humana por contato.

Não inferir a resposta nem remover recursos sem validação.

## Contrato técnico para futura migração

Quando houver autorização para migrar:

- passar explicitamente `aiEnabled`, `aiSection`, `connections`, `models`, `contacts`, `settings`, `cloudMode` e os estados de carregamento;
- preservar todos os `data-action` usados pelos handlers existentes;
- preservar listeners de navegação e formulários;
- não criar um segundo motor de estado nem duplicar mutações;
- manter as credenciais no servidor/Vault; nunca renderizar chaves;
- testar as sete áreas em desktop e mobile;
- cobrir pausa/retomada, simulação, Evolution, motores, failover, privacidade, diagnóstico e estados de erro;
- manter a experiência conversacional atual durante a troca de renderizador.

## Validação

- O módulo extraído ainda não possui testes próprios de paridade.
- A suíte de testes do restante do projeto não prova a equivalência de WhatsApp.
- Não houve alteração de produção ou da configuração Evolution nesta auditoria.
- Testes reais de NVIDIA/OpenRouter/Kilo exigem credenciais e homologação isolada.
