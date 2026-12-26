# Pizza Flow — Requisitos operacionais e decisões do proprietário

Atualizado em 25/12/2026. Documento cumulativo, fonte de verdade para evolução funcional. Antes de perguntar, consultar este arquivo e a conversa relevante. Registrar novas decisões aqui, sem duplicar arquivos. Requisitos confirmados não significam funcionalidades já implementadas ou homologadas.

## 1. Direção do produto
- Uma pizzaria, sistema web responsivo, atendimento presencial primeiro; delivery e WhatsApp integrados posteriormente.
- Preservar a identidade visual atual, aprovada pelo proprietário. Prioridade: corrigir a lógica de pedidos, considerada insatisfatória na versão 0.5.
- Cloudflare Workers Static Assets para frontend, Supabase para autenticação, dados e backend; GitHub como fonte do código.
- Administrador cadastra funcionários e controla relatórios; perfis de caixa/balcão, garçom (celular) e entregador, com permissões distintas. Não pressupor um funcionário exclusivo de caixa: a conta de balcão serve principalmente à estação central da pizzaria.

## 2. Fluxo de salão (confirmado)
1. Garçom seleciona uma mesa no mapa/lista de mesas. Inicialmente dez mesas, quantidade configurável.
2. A comanda exibe itens anteriores, situação de envio/impressão e total acumulado.
3. A ação explícita **Adicionar novo pedido** abre uma tela separada da comanda histórica, com categorias de cardápio (pizzas, bebidas, porções etc.).
4. Garçom monta um carrinho temporário contendo várias pizzas, bebidas e porções, ajusta quantidades e observações, e revisa antes de enviar.
5. Ao finalizar, o sistema registra os itens na mesma comanda e envia somente o novo lote à impressão. Não reimprimir itens antigos automaticamente.
6. Voltar à comanda atualizada da mesa. Novos pedidos podem ser adicionados depois, repetindo o fluxo.
7. Uma única impressora térmica USB ligada ao computador do caixa atende pedidos de cozinha e contas. Pizzas, bebidas e porções do mesmo lote saem juntas na mesma comanda de produção, com mesa, garçom, horário, borda e observações.

## 3. Montador de pizzas (confirmado)
- Ordem: categoria Pizza → tamanho → sabores → borda opcional → observações → adicionar ao carrinho.
- Administrador cadastra tamanhos e máximo de sabores de cada tamanho (1, 2, 3 etc.). Não fixar os limites no código.
- Cada sabor tem preço próprio para cada tamanho disponível. Sem multiplicadores automáticos.
- Preço dos sabores é proporcional à fração da pizza. Com N sabores em partes iguais, somar os preços integrais cadastrados para o tamanho e dividir por N. Exemplo: três sabores de R$ 30, R$ 60 e R$ 45 → R$ 10 + R$ 20 + R$ 15 = R$ 45. Dois de R$ 50 e R$ 40 → R$ 45.
- Borda recheada opcional: no máximo uma por pizza, preço único por tipo de borda, independente do tamanho e aplicado à pizza inteira.
- Não criar adicionais por sabor nem um catálogo de ingredientes extras complexo: os adicionais mencionados pelo proprietário correspondem a bordas e opções semelhantes, aplicados à pizza inteira. Outros tipos, se necessários, serão definidos posteriormente.
- Remoção de ingredientes e instruções especiais: texto livre nas observações, por exemplo “sem cebola na calabresa”. Não exigir seleção estruturada de ingredientes. Destacar observações na impressão.
- Bebidas são produtos individuais por apresentação (350 ml, 600 ml, 2 L etc.), cada uma com preço, estoque em unidades e disponibilidade próprios.

## 4. Cancelamento (confirmado)
- O garçom cancela o item diretamente no sistema, inclusive se já impresso, sem autorização prévia do caixa.
- O garçom informa manualmente à cozinha sobre o cancelamento. Não depender de impressão automática de cancelamento.
- O sistema deve refletir o cancelamento na comanda; preservar histórico e autoria para auditoria. A obrigatoriedade de motivo não foi confirmada pelo proprietário; não introduzir como requisito obrigatório sem decisão.
- Regras técnicas de estorno de estoque para produtos já preparados e itens pagos precisam ser verificadas antes da implementação; não presumir retorno físico de mercadoria.

## 5. Caixa, entrega e integrações (decisões anteriores)
- Comandas e divisão de conta por pessoa e forma de pagamento; registrar totais por dinheiro, Pix e cartão.
- **Recebimento no salão (confirmado):** tanto o garçom quanto o caixa podem registrar pagamentos e concluir a conta. Não exigir passagem obrigatória pelo caixa.
- **Impressão da conta (confirmado):** oferecer a escolha de imprimir ou não, com opções Sim/Não. Salvar a operação independentemente da escolha; utilizar a impressora única do caixa quando solicitada.
- Registrar a conta/funcionário que efetuou o recebimento e a forma de pagamento para rastreabilidade. Não exigir entrega de dinheiro a um funcionário exclusivo de caixa. A rotina física de guarda e conciliação dos valores ainda não foi definida.
- Zonas de entrega configuráveis com taxa fixa.
- Entregador confirma forma de pagamento efetivamente recebida e troco quando em dinheiro; controle de repasse/prestação de contas.
- Atendimento WhatsApp por Evolution API; integração de IA conversacional/voz com Gemini, NVIDIA e Groq conforme configuração. O proprietário confirmou que já possui a Evolution API hospedada em servidor. Disponibilidade contínua, instância conectada, configuração do webhook, credenciais e testes reais ainda precisam ser verificados.
- **Estação central de balcão (confirmado):** computador ligado durante o funcionamento da pizzaria, com login de caixa/balcão para consultar contas, lançar pedidos e operar a impressora térmica USB. Não exige operador exclusivo.
- **Atendimento automatizado (confirmado):** receber pedidos por texto e áudio, interpretar a solicitação, montar o carrinho, calcular os valores com as regras e preços oficiais do sistema, apresentar o resumo e solicitar confirmação explícita do cliente antes de registrar o pedido e encaminhá-lo à cozinha. A IA não inventa preços, disponibilidade ou taxas; o backend valida os dados e evita pedidos duplicados. Encaminhamento para atendimento humano em caso de dúvida ou falha é uma proposta técnica padrão.
- **Atendimento fora do expediente (confirmado):** responder automaticamente pelo WhatsApp informando o horário de funcionamento, sem aceitar pedidos. Horários configuráveis; não presumir horários específicos.
- **Arquitetura recomendada, pendente de aprovação/implantação:** manter webhooks, chamadas de IA e respostas na nuvem 24/7, independentes do computador do balcão, desde que a Evolution API também esteja disponível na nuvem e a instância WhatsApp conectada. Cloudflare Workers pode receber eventos HTTPS e chamar APIs externas; Workers AI é opção adicional, não substituição obrigatória dos provedores escolhidos. Aproveitar o endpoint Supabase já existente como backend de regras e dados, sem duplicar processamento. A estação local permanece responsável pela operação e impressão USB, com fila persistente e sinal de disponibilidade. Validar assinatura/segredo, deduplicação, retentativas, horário America/Sao_Paulo e limites dos serviços. Não confundir recebimento de webhook com aceitação de pedido.
- Estoque unitário para bebidas e outros produtos controlados por unidade. Não pressupor controle por ficha técnica de ingredientes como requisito confirmado.

## 6. Critérios de aceitação da próxima evolução
- Abrir mesa com pedido anterior e iniciar novo lote sem misturar histórico e carrinho.
- Tamanho com limite de um sabor impede selecionar dois; tamanho com limite de três permite um, dois ou três.
- Validar cálculo proporcional e preço de borda também no backend, mantendo preços históricos dos itens enviados. Proposta técnica: arredondar o total em centavos uma vez, sem erros de ponto flutuante.
- Enviar lote de várias pizzas e bebidas, imprimir somente esse lote, evitar duplicação por duplo clique/reenvio; mostrar falha de impressão separadamente do registro do pedido.
- Cancelar item impresso pelo garçom, manter registro e total atualizado; comunicação manual à cozinha.
- Testar recebimento pelo garçom e pelo caixa, fechamento sem impressão e fechamento com impressão solicitada, mantendo o registro financeiro em ambos os casos.
- Testar disponibilidade da estação de balcão, impressão USB, interrupção e retomada da conexão, deduplicação de eventos e comportamento do WhatsApp fora do expediente: informar horários e impedir confirmação de pedidos, inclusive pelo backend.
- Testar interface móvel, permissões, estoque, pagamentos parciais e regressão dos fluxos existentes.
- Itens desta seção são critérios técnicos derivados das decisões, não confirmação de testes concluídos.

## 7. Pendências e gestão de decisões
- Não repetir perguntas já respondidas neste documento. O proprietário orientou a não interromper a execução com perguntas sobre comportamentos operacionais óbvios. Adotar padrões técnicos coerentes, registrar decisões de implementação como tais e consultar o proprietário apenas quando houver uma escolha de negócio relevante, ambiguidade material ou consequência difícil de reverter. Agrupar dúvidas indispensáveis.
- Funcionalidades de concorrentes (KDS, fidelidade, ficha técnica, DRE, etc.) são referências, não requisitos aprovados automaticamente.
- A definição funcional acima não equivale a implantação. Atualizar o arquivo quando houver nova decisão, distinguindo regra aprovada de proposta técnica e estado de homologação.

## 8. Evolução v0.6 — decisões e estado técnico (25/12/2026)
- Autonomia de implementação autorizada; não introduzir perguntas triviais. Prioridade salão e balcão.
- Migração de catálogo: tamanhos P/M/G iniciais com limites 1/2/3, editáveis; preços anteriores convertidos uma única vez em valores explícitos para preservar continuidade. São valores provisórios/importados e devem ser revisados pelo administrador. Nenhum multiplicador na venda.
- Salão: carrinho local temporário, envio atômico de lote, validação de preço no servidor, idempotência por solicitação, histórico separado e indicação da fila de impressão. Pedidos antigos preservados. Agente USB continua responsável pela impressão física.
- Recebimento pelo garçom ou balcão, turno aberto para contabilização; impressão opcional. Não exige funcionário dedicado ao caixa.
- Delivery manual e cotação de IA usam catálogo comum. Horários por dia, inclusive noturno; ausência de configuração implica loja fechada para WhatsApp. Atendimento fora do horário responde sem consultar IA e não confirma pedido. Webhook mantido no Supabase Edge Functions (nuvem 24/7, independente do computador), sem duplicar processamento no Worker de frontend.
- Teste transacional real em rollback: lote de três sabores, limite, preço, estoque, idempotência, novo lote, cancelamento e pagamento pelo garçom sem imprimir. Teste de horários no PostgreSQL aprovado. 16 combinações de telas/perfis renderizadas em DOM simulado. A homologação física da impressora, navegador real e WhatsApp com credenciais reais continua pendente; IA permanece desativada até configuração.

## 9. Correção v0.6.1 — interface móvel
- Evidência do proprietário: cabeçalho do garçom em tela estreita ocupava várias linhas, com controles de conta e tema quebrados e navegação redundante. Priorizar espaço útil para mesas e pedidos.
- Correção: cabeçalho compacto, identificação de conta truncada sem perder o perfil, controles de tema e saída juntos, navegação móvel apenas para perfis com mais de uma área, duas colunas de mesas e produtos em telas estreitas, ações de pedido maiores, modal adaptado e proteção contra duplo envio de formulário.
- Verificação: renderização das 16 combinações de perfil/tela em DOM simulado; mapa, detalhe, carrinho e delivery verificados. Não equivale a homologação em aparelho real. Outros defeitos relatados genericamente permanecem pendentes de identificação.

## 10. Auditoria v0.6.2 — fluxo completo do garçom móvel
- Mapa de mesas com filtros Todas/Ocupadas/Livres, contagem e estado vazio; ações da comanda acima do histórico. Margens, alvos de toque, cabeçalho fixo, valores, textos longos, orientação horizontal e modo escuro revisados.
- Montador de pizzas: tamanhos por toque, busca de sabores, quantidade selecionada, fração proporcional, borda única, observação e edição dos sabores antes de enviar. Carrinho com barra inferior, total, edição, remoção e revisão explícita antes de enviar. Produtos esgotados desabilitados e estoque agregado conferido no carrinho; backend continua sendo a autoridade.
- Recebimento integral como opção inicial, divisão por pessoas/formas de pagamento, escolha explícita do método, saldo e impressão opcional. Cancelamento identifica item/valor e orienta aviso manual à cozinha.
- Rascunhos de salão e solicitações incertas de envio/pagamento preservados por usuário em sessionStorage (recarga da mesma aba; não é garantia após encerrar o navegador). Reenvio com o mesmo identificador; atualização automática protegida contra resposta atrasada durante mutação e interrupção da busca/formulário. Não é modo offline.
- CI principal aprovado (commit 86afb46c097a8c6ab52c441a6026ce5580d3fa08); Chromium/Playwright em demonstração isolada aprovado em 320x568, 375x667, 390x844, 430x932, 768x1024 e 667x375, sem rolagem horizontal detectada nos pontos testados (run 51856019860). Teste simulado de perda de conexão/recarga reutilizou o mesmo identificador. Após esse teste, ajuste adicional moveu ações para o topo da comanda; CI principal dessa revisão também passou. Verificação física em Android/iOS, impressão USB e uso real com rede móvel continuam pendentes. Nenhuma alteração de esquema ou registro de produção nesta revisão.

## 11. v0.6.3 — criação de mesas pelo garçom
- Regra confirmada: garçom pode cadastrar mesas adicionais pelo mapa do salão, sem aprovação do caixa ou administrador. Acesso às demais funções administrativas permanece restrito.
- Botão Nova mesa disponível também no perfil garçom, identificação sugerida e editável; após criar, mostrar todas as mesas. Banco já permitia a operação; teste transacional com perfil garçom confirmou criação, visibilidade e idempotência, com rollback. Nenhum registro de produção criado no teste.

## 12. v0.6.4 — edição e exclusão de mesas
- Garçom, caixa e administrador podem editar o nome de mesas e remover mesas sem comanda aberta, com confirmação. Ao editar uma mesa ocupada, avisar a cozinha; impressões anteriores não são alteradas. Ações auditadas, proteção contra alteração simultânea e nomes ativos duplicados sem distinção de maiúsculas/minúsculas.
- Exclusão lógica (mesa inativa), histórico preservado e identificação reutilizável. Histórico de vendas retém nome registrado na abertura da comanda; registros anteriores foram preenchidos com a identificação vigente na migração.
- Teste transacional no Supabase com garçom passou: renomear, repetir solicitação, impedir exclusão com comanda, preservar identificação histórica, arquivar e reutilizar nome. Teste revertido. Interface móvel inclui botão Gerenciar na comanda. Não houve exclusão de mesas reais nesta revisão.

## 13. v0.7.0 — início da revisão administrativa
- Visão geral: vendas recebidas e ticket médio no período; comandas abertas e alertas operacionais atuais separados. Atalhos de gestão. Período inicial Hoje, calendário America/Sao_Paulo; CSV com valores em reais e formas de pagamento. Cancelamentos filtrados no período (amostra recente limitada pela auditoria disponível).
- Cardápio separado por pizzas, bebidas, porções, bordas e tamanhos; pesquisa, edição de preços explícitos e disponibilidade. Bebidas novas sugerem controle unitário. Estoque com entradas, saídas e contagem, saldo previsto, filtros e proteção contra contagem concorrente. Preço de pizza alterado apenas por tamanho no cardápio.
- Equipe com busca, filtro por perfil e confirmação para desativar/ativar; edição de dados e redefinição segura de senha não incluídas nesta etapa. Filtros de delivery e impressão; edição de taxa de bairro existente. Nenhuma alteração das regras de acesso do garçom.
- Corrigido estorno dos três ou mais sabores no cancelamento de delivery. Teste transacional real de contagem concorrente e estorno aprovado, revertido. Novos testes de navegação administrativa em Chromium e regressão do garçom. Integrações reais e impressão física continuam pendentes; não declarar homologação completa do administrador.

## 14. v0.7.1 — navegação administrativa e equipe
- Evidência do proprietário: menu horizontal administrativo cortado no celular, identificação redundante e controles de período apertados. Substituído por seletor de seções agrupadas (Gestão, Operação e Configuração) com todas as dez áreas; cabeçalho e controles ajustados a 320 px. Navegação dos demais perfis preservada.
- Edição de nome e perfil de funcionários pelo administrador, sem alterar e-mail, senha ou histórico. Não permite elevar funcionário a administrador, alterar conta administrativa, converter identidade de impressão nem trocar perfil de entregador em rota. Proteção contra alterações concorrentes. Redefinição segura de senha e edição de e-mail permanecem pendentes.
- Teste transacional de edição, idempotência e bloqueio de elevação de privilégios aprovado com rollback. Teste de navegador ampliado para 320px e edição de funcionário; verificar resultado da execução antes de homologar.

## 15. v0.7.2 — menu lateral administrativo
- Preferência expressa do proprietário: menu lateral em vez de seletor suspenso. Desktop com barra fixa, grupos Gestão, Operação e Cardápio e configurações, ícones lineares e indicação da seção ativa. Celular com painel lateral modal, acionado pelo botão de menu, fechamento ao selecionar seção, pelo X, toque externo ou Escape; rolagem interna, foco e margens adequadas.
- Mantida a navegação de garçom, caixa e entregador. Não houve alterações de banco ou regras de negócio. Verificação em Chromium inclui abertura/fechamento, dez opções e regressão dos fluxos, inclusive 320 px e modo horizontal.

## 16. v0.7.3 — refinamento visual da visão geral
- Evidência do proprietário: cabeçalho visualmente apertado, filtro de período dominante e botão Abrir mesas ocupando a largura. Nova composição com margens consistentes, título legível, filtro com ícone de calendário e atalho Mesas discreto na mesma linha. Indicadores de recebimentos separados dos operacionais, com hierarquia visual e ícones lineares. Menu lateral preservado, sem alterações de banco ou lógica financeira.

## 17. v0.7.4 — padrão visual administrativo unificado
- Proprietário aprovou a composição da Visão geral v0.7.3 e solicitou extensão às demais abas. Cabeçalhos administrativos compartilhados, título e subtítulo, identificação de seção, ações compactas com ícones, margens, filtros e indicadores consistentes. Atalhos de cadastro no topo de mesas, cardápio/tamanhos, equipe e delivery. Relatórios com filtro de período e exportação compactos. Mantidos layout aprovado da Visão geral, menu lateral e lógica de todos os módulos; garçom e demais perfis sem mudança de apresentação. Nenhuma alteração no banco.
- Testes de navegador ampliados para verificar cabeçalhos, margens, filtros e ações em todos os módulos administrativos.

## 18. v0.7.5 — acesso com usuário e senha
- Proprietário solicitou cadastro de funcionários por nome de usuário e senha, sem e-mail obrigatório. Usuário único, 3–32 caracteres, normalizado em minúsculas, senha inicial mínima de 12 caracteres. Login aceita usuário novo ou e-mail legado; contas existentes permanecem intactas.
- Supabase Auth continua responsável por senha e sessão. Novos usuários são representados internamente por endereço técnico no domínio reservado login.pizzaflow.example.com, sem caixa postal ou envio de e-mail; somente a interface apresenta o usuário. Não usar recuperação por e-mail para esses acessos. Redefinição administrativa segura ainda pendente. Identificador visível ao administrador e ao titular, sem expor senhas; teste SQL de escopo aprovado, revertido.
- Agente de impressão aceita usuário ou e-mail na instalação; configuração existente preservada. Demo não autentica e não persiste senha. Testes de criação/login reais com credenciais escolhidas pelo proprietário e homologação física ainda pendentes.

## 19. v0.7.6 — refinamento do cabeçalho administrativo
- Marca e ícone restaurados no celular, botão lateral, ações de tema/saída com SVG, avatar e identificação do usuário, status de conexão discreto e espaçamento alinhado ao conteúdo. Desktop com contexto da seção ativa; mobile com duas linhas compactas. Alteração exclusiva da apresentação administrativa; menu lateral, autenticação e dados preservados.

## 20. WhatsApp e IA — decisões do proprietário e execução inicial v0.7.7
- Atendimento autônomo, adaptável à conversa. Texto e áudio recebido; resposta apenas em texto. Dados comerciais consultados no sistema. Cliente confirma endereço a cada pedido; guardar número, nome e endereço. Após confirmação explícita e validação de valores/estoque, pedido de pagamento na entrega (Pix, dinheiro ou cartão) imprime imediatamente. Pix antecipado exige conferência humana de recebimento antes de liberar cozinha; comprovante não é confirmação. Perguntar troco quando necessário.
- Transferência por alerta a grupo ou número configurado, com contato e motivo. Mensagem manual da equipe pausa somente aquele contato por 12h configuráveis; reinicia a contagem a cada intervenção. Distinguir mensagens da IA das humanas. Retomar na próxima mensagem após expiração. Sem central de conversas nesta etapa. Fora do horário informar fechamento e reabertura; agendamento opcional configurável. Evolution existente: criar/selecionar instância, QR/pareamento, webhook autenticado, reconexão conforme versão. Painel do desenvolvedor adiado.
- v0.7.7: painel de configuração, personalidade guiada + instruções livres, cadastro de chaves no Vault, listagem dinâmica via servidor, seleção de modelos, testes individuais, rotas de contingência Gemini/NVIDIA/Groq sem repetição (até três tentativas). Itens retornados sem metadados de capacidade exigem teste; Groq transcrição identificada separadamente. Correções anteriores de LID mapeado e tamanho obrigatório. Sem credenciais configuradas; atendimento real permanece desabilitado. As demais decisões acima são escopo pendente, não funcionalidades homologadas.

## 21. v0.7.8 — central visual e gestão Evolution
- Quatro áreas administrativas (Visão geral, WhatsApp, Provedores, Atendente), etapas de configuração, cartões com chave/modelo/contingência, identidade visual responsiva. Chave individual consultada antes de salvar, sem persistir chave no DOM ou em armazenamento local; chave e modelo gravados no Vault. Preferência ao modelo selecionado sobre configuração legada.
- Evolution API v2: listagem resumida de instâncias, criação WHATSAPP-BAILEYS com confirmação, conexão QR PNG ou código de pareamento quando retornado pela API, consulta de estado e seleção explícita da instância para o Pizza Flow. Sem exclusão, desconexão ou substituição automática de webhook nesta entrega. Não sincroniza histórico completo na criação. Operações autenticadas como administrador, credenciais no servidor. Compatibilidade precisa ser verificada com a instalação real. IA real desativada; interface permite desligar, mas não oferece ativação nesta fase. Regras de intervenção, alertas, Pix antecipado, memória e agendamento continuam pendentes.

## 22. v0.7.9 — configuração Evolution com chave Master
- URL e API Key Master são suficientes para iniciar o cadastro; segredo de webhook aleatório gerado localmente por CSPRNG e armazenado no Vault no primeiro cadastro. O segredo e a chave não são retornados nas consultas de configuração. Selecionar instância exclusiva antes de configurar webhook.
- Consulta e configuração autenticadas por administrador, destino fixo Pizza Flow, eventos MESSAGES_UPSERT e SEND_MESSAGE, base64 e sufixo por evento desativados. Verificação por leitura dos parâmetros, recusa de destino externo/extra eventos/IA ativa. Compatibilidade com headers e formato da Evolution requer teste real; não equivale a confirmar recebimento. Sem alteração externa enquanto não houver credenciais e ação explícita no painel. A chave Master tem escopo global: para entrega a terceiros, separar instâncias/servidor ou limitar privilégios administrativos antes de fornecer acesso. IA continua desativada; tratamento de envio manual ainda pendente.

## 23. v0.7.10 — referência Evolution 2.3.8
- Proprietário informou Evolution API 2.3.8 e https://doc.evolution-api.com. Código oficial da tag 2.3.8 (https://github.com/evolution-foundation/evolution-api/tree/2.3.8) confirma rotas de criação, conexão, estado, listagem, webhook por instância e cabeçalhos personalizados. Eventos MESSAGES_UPSERT e SEND_MESSAGE disponíveis; distinguir saída manual de IA ainda requer implementação e homologação.
- Diagnóstico somente leitura consulta GET / para versão e GET /instance/fetchInstances para autorização de listagem, com resposta sanitizada. Não certifica conexão de telefone, webhook nem chave global. Sem atualização da hospedagem ou modificação de instâncias externas. Teste real depende de credenciais cadastradas. Acesso Master precisa ser isolado antes de disponibilizar gestão ao cliente.

## 24. v0.7.11 — instância dedicada pizzaflow
- Proprietário testou com sucesso a listagem da Evolution e solicitou eliminar a lista geral. Nome técnico adotado: `pizzaflow`, fixo em servidor e banco. Busca somente por `instanceName=pizzaflow`, sem retorno de tokens ou outras instâncias. Reutiliza sessão aberta, conecta sessão existente desconectada ou cria instância ausente com QR/código. Status é consulta somente leitura; criação não é repetida automaticamente após falha. Escolha QR ou número com DDI para pareamento, atualização de status manual. A resposta da Evolution pode exigir nova consulta para gerar código.
- RPC de configuração rejeita nomes diferentes; webhook exige instância vinculada. Credenciais já cadastradas preservadas, vínculo anterior não alterado até conexão explícita. Nenhuma instância externa modificada nesta entrega. Ainda necessário testar o pareamento real. Fonte release 2.3.8: controller, router e monitor (consulta ausente retorna 404 específico).

## 25. v0.7.12 — homologação real controlada de WhatsApp
- Proprietário solicitou botão ligar/desligar e IA ligada para teste. Modo de homologação responde a mensagens reais da instância pizzaflow com prefixo [Teste Pizza Flow], sem criar propostas, pedidos, pagamentos ou impressão. Banco bloqueia draft/confirm reais nesse modo; ativação comercial permanece indisponível. Horário não impede respostas de teste, sem presumir horário real. Um provedor configurado basta; Groq opcional (sem Groq, solicitar texto). Configuração de IA ou credenciais volta a desativar por segurança.
- Verificação externa usando credenciais no Vault: sessão WhatsApp open, destino e autorização do webhook conferidos, NVIDIA modelo selecionado com resposta JSON válida em HTTP 200, max_tokens 1024. Consulta feita com extensão HTTP em transação revertida, sem expor segredos. Painel apresenta data e resultado do último evento recebido. Não equivale a homologação de mensagem real do proprietário. Regras de intervenção humana, alertas, memória, Pix e agendamento ainda não homologadas; não liberar operação comercial.

## 26. v0.7.13 — apresentação das mensagens WhatsApp
- Proprietário autorizou lapidar mensagens com a NVIDIA existente e documentação Evolution 2.3.8. Instruções de conversa naturais e concisas, uma pergunta pertinente por vez, negrito WhatsApp, parágrafos e alternativas numeradas; configuração de emojis preservada. Formatação server-side, divisão de textos longos por parágrafos em até três envios, atraso 250–1100 ms, prévia de link desabilitada, verificação de estado antes de cada envio, sem repetição automática em caso de entrega incerta. Simulação usa cotação do núcleo sem registrar pedido real.
- Imagem oficial do cardápio PNG/JPEG até 600 KB, armazenada em tabela privada com RLS; cadastro pelo admin, leitura exclusiva do serviço. Envio por base64 quando cliente pedir foto/imagem do cardápio, sem aceitar URL da IA ou cliente. Botões nativos somente em teste explícito para número autorizado; menu textual enviado primeiro. Interpretação de respostas de botão/lista; recebimento real depende do Baileys. Referências: código DTO/controller da tag 2.3.8 e issue #2404 (botões aceitos sem entrega). IA permanece em homologação, sem pedidos, cobrança ou impressão. Antes da alteração, 1 mensagem processada com resultado test_reply e zero erros.

## 27. v0.7.14 — revisão administrativa mobile clara
- Feedback do proprietário: melhorar login, últimas operações, cardápio, caixa, WhatsApp e IA; permitir cadastrar outros administradores e produtos pelo estoque. Em todas as telas registrar somente preço de venda, não custo de aquisição. Relatórios, mesas, delivery e fila preservados, com regressão. Campos de custo retirados do cadastro/movimentação e snapshot; servidor ignora custo de clientes legados, preserva dados anteriores sem exibi-los. Estoque: novo produto com controle por unidade, editar e movimentar. Login com botão mostrar/ocultar senha; timeline de atividade com nomes traduzidos; caixa com dinheiro esperado em destaque.
- Administradores podem criar novos administradores; criação exige confirmação do perfil completo na interface, proteção de edição/desativação de contas administrativas preservada. Não criar conta real sem solicitação de credenciais. Alteração da URL Evolution exige chave correspondente, para evitar encaminhar chave antiga a outro servidor.
- WhatsApp e IA: aba Assistente IA, proposta de uma alteração por vez no nome/preço/situação de produto existente ou instruções da atendente, via provedores cadastrados; antes/depois, confirmação humana, validação de campos e concorrência no banco, auditoria. Não edita código, chaves, usuários, estoque, pagamentos ou arquivos arbitrários; instruções alteradas desligam a IA para nova revisão. Testes SQL revertidos. Sem alteração comercial real durante teste; IA de WhatsApp continua em homologação.

## 28. Atendimento WhatsApp — memória de homologação (revisão do servidor)
- Carrinho separado por conversa, expiração de duas horas, persistência após envio bem-sucedido vinculada ao evento, sem uso do draft comercial. Estado inclui itens, tamanho, sabores, nome, rua/número, bairro, pagamento, Pix antecipado/entrega e troco; validação de catálogo e cálculo de subtotal, taxa e total pelo núcleo. Confirmação textual só conclui simulação após orçamento; nova confirmação não duplica; alteração ou novo pedido reinicia revisão. Nenhum pedido real, cobrança ou impressão liberados. Instruções de extração e reconhecimento determinístico para pedidos simples e refrigerantes; falha de geração preserva carrinho. Mantidas correções anteriores de formatação e resposta direta NVIDIA; código do servidor reconciliado com GitHub. Teste SQL revertido e cenário sintético com chamada real NVIDIA confirmado em R$ 76,60, após corrigir perda do primeiro item. A escolha atual do provedor e ativação são preservadas; não alteramos credenciais. Homologação por telefone e regras comerciais completas (intervenção manual, conferência Pix, alertas e impressão real) continuam pendentes.

## 29. Botões contextuais e contingência de provedores — webhook v11
- Ativados em homologação botões nativos opcionais nas saudações, escolha de pagamento, modalidade Pix e revisão do pedido. Texto completo enviado primeiro; o envio complementar de botões tem limite de 5 s, sem repetição ou pausa por falha exclusiva desse recurso. Cada conjunto usa token associado ao carrinho persistido: cliques antigos não confirmam novos pedidos. Comandos em texto equivalentes, cardápio, refrigerantes e taxas de entrega consultados no catálogo. Escolhas exatas de pagamento e Pix são determinísticas. Suporte físico de botões no Baileys ainda deve ser validado; issue Evolution #2404. Sem cobrança ou pedido real.
- Gemini configurado pelo proprietário como principal e NVIDIA de contingência. Consulta real da chave Gemini mostrou catálogo HTTP 200; modelo gemini-2.5-flash-lite retornou 404 duas vezes ao gerar. Modelo gemini-3.1-flash-lite testado HTTP 200 com JSON válido e substituído com auditoria de manutenção, sem trocar credenciais ou estado ligado. Teste simulado confirmou contingência após HTTP 503 e bloqueio de opção antiga. Logs de provedor e tentativa de botão sem conteúdo privado. Próximas prioridades: intervenção humana 12h, alertas, Pix comprovante, envio à cozinha após homologação comercial.
