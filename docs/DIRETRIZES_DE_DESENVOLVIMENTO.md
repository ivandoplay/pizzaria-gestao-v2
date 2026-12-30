# Diretrizes de Desenvolvimento — Pizza Flow

> Documento de referência vivo. Consultar antes de planejar, implementar, revisar ou publicar mudanças.
> Atualizar quando o coordenador aprovar uma nova decisão. Não transformar hipóteses em requisitos.

## 1. Objetivo do projeto

O Pizza Flow é um sistema de gestão de pizzaria feito para uso real e entrega a um cliente. O MVP existente deve ser lapidado: corrigir bugs, completar e estabilizar funcionalidades, melhorar a experiência visual e operacional e organizar o código para facilitar manutenção e evolução.

O objetivo não é reescrever o sistema por preferência técnica. Evoluir preservando o que já funciona.

## 2. Papéis e colaboração

- O usuário é o coordenador do produto e participa das decisões funcionais e de prioridade; não precisa programar para orientar o desenvolvimento.
- O engenheiro responsável deve traduzir necessidades em requisitos claros, auditar o estado real do repositório, propor soluções, implementar, testar e explicar resultados em linguagem simples.
- Não perguntar repetidamente decisões já registradas aqui.
- Fazer perguntas quando faltar uma decisão de produto, houver ambiguidade que altere o comportamento esperado, risco relevante ou impacto comercial.
- Decisões técnicas reversíveis e de baixo risco podem ser tomadas autonomamente, desde que respeitem este documento.
- Não afirmar que algo foi testado, corrigido, publicado ou concluído sem evidência da execução correspondente.

## 3. Princípios obrigatórios

1. **Preservar funcionalidades:** não remover, simplificar ou alterar fluxos existentes sem necessidade demonstrada e sem registrar o impacto.
2. **Auditar antes de alterar:** entender código, dados, dependências e fluxo atual antes de editar.
3. **Resolver a causa:** evitar correções cosméticas que escondam problemas de lógica.
4. **Trabalhar por etapas:** uma área/aba por vez, com escopo, critérios de aceite e testes.
5. **Consistência:** manter padrões visuais e comportamentais entre todas as abas.
6. **Responsividade real:** validar uso em celular e desktop, não apenas reduzir a largura da tela.
7. **Manutenibilidade:** reduzir duplicação e acoplamento; organizar módulos de acordo com responsabilidades reais.
8. **Segurança e integridade dos dados:** validar permissões, entradas, dinheiro, estoque e operações que não podem ser duplicadas.
9. **Transparência:** distinguir fato verificado, hipótese, risco e decisão pendente.
10. **Documentação útil:** registrar decisões, regras e instruções que evitem redescobrir contexto.

## 4. Ordem de trabalho aprovada

1. Diagnóstico geral do produto e das abas, sem refatoração prematura.
2. Definição de padrões comuns de interface e experiência.
3. Avaliação e decisão da arquitetura, navegação, rotas e carregamento.
4. Lapidação funcional e visual, uma aba por vez.
5. Testes de regressão, integração, desktop e mobile.
6. Revisão final e publicação controlada.

A primeira área funcional escolhida é **Visão Geral**. WhatsApp e IA ficam para a etapa final, pois a qualidade conversacional atual foi considerada boa pelo coordenador. Preservar esse comportamento; não reescrever o motor de IA durante a lapidação de outras abas sem uma necessidade crítica comprovada.

## 5. Stack e publicação

Arquitetura oficial informada pelo coordenador:
- GitHub: repositório e histórico do código.
- Supabase: banco de dados e Edge Functions.
- Cloudflare: publicação/infraestrutura de frontend e serviços conforme a configuração do projeto.

Não introduzir Vercel como arquitetura ou destino de deploy, salvo decisão explícita posterior do coordenador.

Não publicar automaticamente mudanças só porque foram implementadas. Separar commit, validação e deploy; confirmar o ambiente e o efeito antes de publicar.

## 6. Processo obrigatório para cada aba

Para cada aba:
1. Mapear o comportamento atual e as dependências.
2. Identificar bugs, lacunas funcionais, inconsistências visuais e riscos.
3. Descrever o comportamento desejado em linguagem simples.
4. Registrar requisitos e critérios de aceite.
5. Implementar mudanças pequenas e rastreáveis.
6. Testar cenários normais, limites, erros e permissões.
7. Validar desktop e mobile.
8. Verificar regressões nas áreas conectadas.
9. Atualizar este documento ou a especificação da aba quando uma regra mudar.
10. Entregar um resumo: o que mudou, o que foi testado, o que ficou pendente e evidências.

Não marcar uma aba como pronta apenas por estar visualmente bonita.

## 7. Critérios gerais de qualidade

- A interface deve ser clara, consistente, legível e rápida.
- Componentes, botões, filtros e formulários devem ter comportamento funcional, estados de carregamento, vazio e erro quando aplicável.
- Navegação deve preservar contexto e evitar ações inesperadas.
- Dados exibidos devem ter origem e regra de cálculo identificáveis.
- Valores monetários devem usar centavos inteiros internamente e formatação pt-BR na interface.
- Datas e períodos devem respeitar o fuso de negócio definido pelo sistema; não depender inadvertidamente do fuso do dispositivo.
- Ações financeiras e de estoque devem ser idempotentes ou protegidas contra duplicação quando aplicável.
- Transações que alteram comandas, itens e estoque devem seguir uma ordem consistente de bloqueios: comanda/pedido primeiro, itens em ordem estável e produtos em ordem crescente de ID. Não inverter essa sequência entre cancelamento individual, cancelamento integral e inclusão de itens.
- Logs nunca devem registrar mensagens completas de clientes, telefones, endereços, dados de pagamento, chaves ou corpos brutos de respostas dos provedores. Preferir IDs técnicos, contagens, status HTTP e códigos de erro sanitizados.
- Previews do Cloudflare Pages devem operar em modo demonstração e nunca autenticar ou executar RPCs no Supabase de produção. Somente o build da branch `main` pode habilitar o backend de produção; builds de branches não principais devem falhar de forma segura para demo.
- Acessibilidade básica: rótulos, foco visível, contraste, semântica e alvos de toque adequados.

## 8. Visão Geral — requisitos já aprovados

Finalidade: ser um resumo geral da pizzaria, combinando visão comercial, financeira e operacional do dia.

### Indicadores principais

No topo, apresentar:
1. **Faturamento do dia:** valor total dos pedidos realizados (criados) na data atual, independentemente de serem entregues/retirados ou pagos em outra data. A data de realização do pedido define o dia ao qual a venda pertence. Não confundir esse indicador com recebimentos efetivos no caixa.
2. **Pedidos do dia:** quantidade de pedidos registrados na data atual até o momento, não apenas pedidos abertos.
3. **Ticket médio:** faturamento do dia dividido pela quantidade de pedidos do dia, com tratamento para zero pedidos.

Os três indicadores devem considerar a mesma data e a mesma população de pedidos, para evitar números incompatíveis. Pedidos físicos cancelados são excluídos tanto da quantidade quanto do faturamento. Pedidos de delivery não podem ser cancelados pelo sistema. Atualizar quando novos pedidos forem registrados.

### Resumos e atalhos

- Mostrar resumo de entregas e retiradas.
- Mostrar alertas de produtos com estoque baixo e produtos esgotados.
- Incluir atalhos aprovados:
  - Novo pedido/comanda.
  - Pedidos em andamento.
  - Financeiro.
- Alertas de estoque devem permitir acesso à área de estoque quando essa navegação estiver definida.

### Regra de data aprovada pelo coordenador

- **A data do pedido determina o dia do faturamento.** Exemplo: pedido realizado hoje, mas entregue e pago amanhã, entra no faturamento do dia de hoje.
- A data do recebimento deve continuar sendo registrada separadamente para conciliação e visão de caixa/financeira. Não deslocar o faturamento para o dia do pagamento.
- O sistema deve preservar, no mínimo, `created_at` (data/hora de criação do pedido) e a data/hora efetiva do recebimento, sem sobrescrever uma pela outra.

### Regras de inclusão e cancelamento aprovadas

- **Pedidos físicos cancelados deixam de contar**: devem ser excluídos da quantidade, faturamento e ticket médio.
- **Entregas por motoboy não podem ser canceladas**: a operação e as permissões do sistema devem impedir o cancelamento de pedidos da modalidade `delivery`. Não basta ocultar o botão na interface; a regra também deve ser protegida no backend/banco. Retirada (`pickup`) e consumo no local (`dine_in`) são pedidos presenciais e podem ser cancelados.
- **Cancelamento de comanda do salão**: o garçom pode cancelar a comanda inteira ou somente um item. O cancelamento integral exige motivo; no cancelamento individual, o motivo é opcional. Ambos preservam o histórico e devolvem ao estoque os itens cancelados.
- **Aviso à cozinha**: se um item já foi enviado à cozinha, seu cancelamento individual deve gerar uma ordem de impressão de cancelamento. Ao cancelar a comanda inteira, gerar um único aviso contendo todos os itens já enviados. Itens ainda não enviados não devem gerar aviso de cancelamento.
- Falha na entrega não deve ser tratada automaticamente como cancelamento. Preservar o pedido e seu histórico, permitindo o fluxo operacional já existente de tratamento/reentrega, sem apagar o registro.

### Regras ainda a confirmar tecnicamente

- Identificar a fonte canônica dos pedidos e o momento em que um pedido é contado.
- Confirmar como delivery, retirada e salão são representados e se compartilham o mesmo identificador de pedido.
- Confirmar o tratamento de estornos e outras exceções financeiras que não sejam cancelamento.
- Confirmar fuso horário e virada operacional do dia.
- Não inferir regras de estorno ou outras exceções financeiras sem consultar o coordenador caso alterem os indicadores.

### Critérios de aceite iniciais

- Os indicadores refletem apenas os pedidos criados no dia atual, no fuso de negócio; o dia do pagamento não altera o dia de faturamento.
- Pedidos do dia são contados uma única vez, sem confundir itens, comandas ou vendas.
- Faturamento e ticket médio usam a mesma regra de inclusão.
- Com zero pedidos, ticket médio aparece como R$ 0,00 sem erro.
- Atualizações de pedidos atualizam os indicadores sem exigir recarga manual indevida.
- Atalhos levam às ações/abas corretas e respeitam permissões.
- Estoque baixo e esgotado não são confundidos.
- A tela funciona em celular e desktop, inclusive com nomes e valores longos.
- Não quebrar a navegação, login, permissões ou outras páginas.

## Atendimento WhatsApp e IA

Diretrizes funcionais já aprovadas para o atendimento automatizado:

- O atendimento deve ser autônomo e operar sem transferência automática para atendente humano.
- O gerenciamento de provedores deve permitir configurar um único motor principal e um único secundário entre NVIDIA, OpenRouter e Kilo AI. NVIDIA permanece como padrão inicial; a escolha pode ser alterada pelo administrador no painel.
- O failover é sequencial e explícito: o secundário só é tentado quando o principal falha; não executar os dois em paralelo nem permitir roteamento adicional oculto dentro dos gateways.
- OpenRouter e Kilo podem usar seus roteadores gratuitos (`openrouter/free` e `kilo-auto/free`) somente com filtros de privacidade exigidos (`data_collection: deny`, `zdr: true`, `require_parameters: true`, `allow_fallbacks: false`). Se o gateway não encontrar rota que cumpra os filtros e suporte saída estruturada, falhar fechado e não encaminhar dados pessoais por uma rota menos restrita.
- Groq permanece restrito à transcrição de áudio; não é um motor de raciocínio conversacional.
- A IA deve ser o caminho principal de interpretação e decisão, com chamadas sucessivas de ferramentas quando necessário. Regras determinísticas servem como validações, proteção de dados, cálculo e execução segura — não como um chatbot rígido que assume o atendimento quando o modelo falha.
- Se o provedor estiver indisponível ou o limite de raciocínio for atingido, informar a instabilidade, preservar o carrinho e pedir nova instrução. Nunca afirmar que um pedido foi concluído ou confirmado sem evidência.
- A memória não deve ser compartilhada entre pedidos diferentes. Usar apenas o contexto da conversa/pedido atual, respeitando as configurações de memória e privacidade.
- O parâmetro legado `handoff_after`, enquanto existir por compatibilidade, representa o limite para pedir esclarecimento adicional; não autoriza transferência para uma pessoa.

### Provedores de IA — decisão aprovada em 2026-12-29

- Provedores disponíveis: NVIDIA, OpenRouter e Kilo AI.
- Configuração: exatamente um motor principal e, opcionalmente, um motor secundário diferente.
- NVIDIA é o padrão inicial; o administrador poderá alterar a ordem pelo painel.
- Os roteadores gratuitos OpenRouter Free e Kilo Auto Free são opções permitidas apenas quando a própria requisição exigir política de não coleta, retenção zero, suporte a parâmetros estruturados e ausência de fallback oculto.
- Se não existir rota gratuita compatível com os requisitos de privacidade, a tentativa deve falhar sem relaxar os filtros.
- A troca de provedor deve preservar o mesmo prompt, histórico do pedido atual, esquema de resposta, limites de autonomia e validações do servidor.
- A configuração de provedor deve deixar a IA desligada até o administrador testar os motores e reativar o atendimento.
- A chave API e os modelos devem permanecer no Vault; o painel pode receber somente indicadores de chave configurada e identificadores de modelos, nunca os segredos.
- Nenhuma alteração em produção está autorizada por esta decisão; migration e código devem ser homologados antes da publicação.

## 9. Segurança de dados de teste e estado de conversa

- Históricos de clientes, telefones, endereços, mensagens e estados de pedidos são dados operacionais e nunca devem ser versionados no Git, mesmo quando o conteúdo aparentar ser fictício.
- Memória persistente de execução deve ficar em armazenamento apropriado no servidor/banco, com controles de acesso e retenção; não em JSONs por telefone dentro do código-fonte.
- O caminho `supabase/functions/_shared/memoria/` é reservado para estado runtime local e deve permanecer ignorado pelo Git. Não colocar fixtures nessa pasta.
- Fixtures devem ficar em `test/fixtures/` ou pasta equivalente, usar dados sintéticos claramente identificados e telefones não roteáveis/sem aparência de contato real.
- Testes automatizados não podem enviar mensagens, criar pedidos ou modificar dados no projeto de produção. Testes remotos exigem ambiente explicitamente identificado como homologação, credenciais fornecidas por variáveis de ambiente e proteção que bloqueie a URL de produção.
- Não incluir chaves, tokens ou credenciais em scripts de teste. Mesmo a chave anon pública deve ser fornecida por ambiente e usada apenas em ambiente autorizado.
- Ao remover arquivos sensíveis, lembrar que a exclusão no commit atual não apaga cópias em commits anteriores. Se houver evidência de dado real, avaliar rotação/revogação de credenciais e procedimento de limpeza de histórico com o responsável pelo repositório.

## 10. Registro de decisões

- A evolução começa pelo diagnóstico geral e pela definição funcional de cada aba.
- A primeira aba a ser especificada e lapidada é Visão Geral.
- Visão Geral é um resumo misto: vendas/faturamento do dia, contexto financeiro, operação e estoque.
- Atalhos aprovados: Novo pedido/comanda, Pedidos em andamento e Financeiro.
- Indicadores aprovados: Faturamento do dia, Pedidos do dia até o momento e Ticket médio.
- Regra financeira aprovada: o faturamento é atribuído à data de realização/criação do pedido, mesmo quando entrega e pagamento ocorrerem em outro dia; recebimentos permanecem registrados separadamente.
- Regra de cancelamento aprovada: pedidos físicos cancelados deixam de contar em pedidos, faturamento e ticket médio; entregas por motoboy não podem ser canceladas; retirada e consumo local podem ser cancelados. Comandas do salão podem ser canceladas por inteiro ou por item, com aviso automático à cozinha para itens já enviados. Falha de entrega não equivale a cancelamento.
- A IA conversacional atual é considerada boa pelo coordenador; preservar e deixar sua revisão para a última etapa.
- A decisão de rotas e da arquitetura definitiva será tomada depois do diagnóstico, não antecipadamente.

## 11. Como atualizar este documento

- Acrescentar decisões aprovadas com linguagem objetiva e data quando útil.
- Marcar itens não decididos como pendentes; nunca preencher lacunas com suposições.
- Se uma decisão nova contradizer uma antiga, atualizar a regra antiga e registrar a mudança.
- Consultar este documento no início de cada nova etapa de desenvolvimento.


## 12. Auditorias por módulo

As especificações de paridade e critérios de aceite ficam nos seguintes documentos:

- `docs/modules/users-parity.md`: equipe e entregadores.
- `docs/modules/tables-parity.md`: mesas, comandas e vínculo WhatsApp → mesa.
- `docs/modules/cash-parity.md`: caixa e repasses.
- `docs/modules/catalog-parity.md`: cardápio, preços e tamanhos.
- `docs/modules/stock-parity.md`: estoque e movimentações.
- `docs/modules/delivery-parity.md`: entrega, retirada e consumo local.
- `docs/modules/print-parity.md`: fila e agente de impressão.
- `docs/modules/reports-parity.md`: relatórios e datas financeiras.
- `docs/modules/whatsapp-parity.md`: webhook, IA, provedores e decisões pendentes.

Uma caixa marcada como `[x]` significa que o comportamento foi encontrado no código ou coberto por evidência já disponível; não significa automaticamente que a migration foi aplicada em produção ou que o fluxo físico/cloud ponta a ponta foi homologado. Itens `[ ]` permanecem pendentes até validação correspondente.

## 13. Limites de publicação e homologação

- Alterações de código continuam somente na branch de desenvolvimento aprovada até revisão e autorização de integração.
- Migrations novas devem ser validadas em banco isolado; não executar em produção por conveniência ou para desbloquear testes.
- A criação de uma branch de banco Supabase pode gerar cobrança por hora. Obter aprovação explícita do coordenador para o custo antes de criá-la.
- A Edge Function `pizza-flow-whatsapp` ativa em produção não deve ser substituída sem autorização específica.
- Não abrir, reabrir ou integrar PR automaticamente. Confirmar estado da branch, divergência e resultados de CI antes de propor integração.
- Se CI não iniciar para o head atual, não apresentar resultados de um commit anterior como validação do atual. Registrar a limitação e executar testes locais/isolados quando disponíveis.


## 14. Registro de homologação no projeto Supabase existente — 2026-12-30

- Foram aplicadas no projeto Supabase principal `Pizzaria` as migrations de banco de `202612290001` até `202612300004`, além da migration `legacy_provider_compatibility`.
- Antes da aplicação, as oito migrations funcionais foram executadas em uma única transação de ensaio e revertidas com `ROLLBACK`; a migration de compatibilidade também passou por ensaio revertido.
- A migration `202612300003` foi ajustada na branch para corresponder à definição real de `pf_cancel_item` instalada pela migration anterior.
- A migration de compatibilidade preserva os identificadores Gemini/NVIDIA/Groq usados pelo frontend atualmente publicado e mantém os novos identificadores NVIDIA/OpenRouter/Kilo no banco.
- A coluna de origem dos itens, as ações de vínculo WhatsApp→mesa, os rótulos de modalidade nos tickets, os índices e os triggers de proteção de entregadores foram verificados após a aplicação.
- Não foi criado projeto ou branch Supabase adicional; não foi provisionado compute adicional.
- A Edge Function `pizza-flow-whatsapp` não foi publicada nem substituída. O frontend Cloudflare também não foi publicado nesta etapa.
- As migrations estão no banco principal, mas isso não significa que todo o código da branch de desenvolvimento esteja publicado ou homologado ponta a ponta.


## 15. Correções e validação de regressão — 2026-12-30

- A proteção de entregadores `out`/`failed` foi verificada no banco principal por teste transacional com `ROLLBACK`: desativação bloqueada, mudança de papel bloqueada e atribuição a perfil inativo rejeitada. Após o teste, nenhum pedido sintético permaneceu e o perfil real de entregador continuou ativo.
- `src/domain/cash.js` passou a rejeitar motivos de sangria/reforço compostos apenas por espaços.
- `src/interface/pages/tables.js` passou a encaminhar as opções `ui` para o renderer de detalhe, corrigindo `ReferenceError` ao abrir Mesas.
- A tela de edição de usuário agora explica e restringe a mudança de papel quando o entregador tem entregas pendentes.
- Os testes de lote de mesa foram alinhados ao modelo de domínio: quantidade é armazenada no campo `qty` de uma linha de item, não como linhas duplicadas.
- A prévia demonstrativa continua sem oferecer o vínculo WhatsApp→mesa, que depende do backend cloud.
- CI e validação concluídos com sucesso no head `ee46a895fb860d3922c54b693f90b2abfbfe54c3`: 61 testes focados + 472 testes completos, sem falhas; sintaxe, build, TypeScript das Edge Functions, testes do webhook, isolamento do preview e bundle estático também passaram.
- Auditoria visual e navegador mobile passaram no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; o head atual posterior alterou apenas um teste, sem modificar a interface.
- Permanecem fora do escopo autorizado: merge para `main`, publicação do frontend Cloudflare, publicação da Edge Function WhatsApp e testes reais com impressora física/contas Auth isoladas.


## 16. Diagnóstico do webhook e correção preparada — 2026-12-30

- Os logs do gateway Supabase da função `pizza-flow-whatsapp` versão 120 registraram 990 respostas HTTP 400 associadas a `request.sb.apikey.authorization.error=invalid` entre 2026-12-29 16:06 UTC e 2026-12-30 16:04 UTC. Houve também 1.091 respostas HTTP 200 em janela anterior; isso não comprova entrega de mensagens ao cliente.
- A inspeção do código ativo confirmou que a versão 120 ainda usa o handler legado e não valida o segredo próprio do webhook. Não substituir essa função por um código que apenas aceite a chave pública Supabase: isso deixaria o endpoint sem autenticação de origem.
- A branch prepara a correção coordenada: Evolution envia a chave pública Supabase em `apikey` e o segredo exclusivo em `x-pf-webhook-secret`; a nova Edge Function valida o segredo antes de processar eventos. O segredo não é enviado em `Authorization`, evitando que o gateway o interprete como chave Supabase.
- A configuração Evolution lê o webhook existente, preserva destinos externos e só altera a instância exclusiva do Pizza Flow; depois confirma os headers persistidos. O segredo service_role nunca é enviado à Evolution.
- Testes automatizados passaram após a alteração: 61 testes focados e 472 testes completos, sem falhas; validação de tipos Deno, webhook, build e preview também passaram no head `87822178224de384b28013329434a965a5dba40f3`.
- Cloudflare Pages criou preview bem-sucedido para esse head (`2558ea35`); o deployment canônico de produção continua apontando para `main` (`4cb6d679698f3b3c0add8a65394ca6a40c222d56`).
- Nenhuma Edge Function foi publicada e nenhum webhook da Evolution foi reconfigurado. A correção exige uma janela coordenada de release e autorização explícita antes de alterar o tráfego real.

- Auditoria read-only de integridade no banco principal: 0 produtos com preço/custo/estoque/mínimo inválidos; 22 itens sem quantidade/preço inválidos, órfãos ou origem inválida; 8 pedidos sem entregas pendentes órfãs, taxa indevida ou cancelamento WhatsApp; 1 pagamento sem valor/método inválido ou órfão; 1 turno aberto e nenhum turno fechado sem contagem/esperado. Os dados foram agregados; nenhum dado pessoal foi consultado ou alterado.


## 17. Auditoria de divergência Git — 2026-12-30

- Comparação por árvore: `main` contém 123 arquivos versionados e a branch de desenvolvimento 243. Todos os 123 caminhos de `main` também existem na branch; a branch acrescenta 120 arquivos.
- Há 43 caminhos compartilhados com conteúdo diferente. Os quatro commits exclusivos recentes de `main` têm seus caminhos presentes na branch; verificações pontuais confirmaram o redesign WhatsApp (`app.js`/`style.css`), o teste da página de usuários, a atualização do teste mobile e a correção de normalização em `server/integrations.js` (este último arquivo está byte a byte idêntico ao de `main`).
- A divergência do grafo continua: branch `feat/ai-autonomous-tool-loop-20261228` está 638 commits à frente e 4 atrás, com merge-base `a33aea781fc538fb5d06c77f8237d007aedef63b`. A presença dos arquivos não elimina a necessidade de revisão semântica dos 43 arquivos divergentes.
- PR #42 continua fechado sem merge. Nenhuma integração foi feita em `main`; preparar uma integração candidata separada e revisar os 43 caminhos antes de propor PR.

## 18. Privacidade dos provedores de IA e regressão final — 2026-12-30

- O contexto de IA foi minimizado: nome, endereço e bairro já armazenados não são enviados como valores; somente indicadores de preenchimento. Histórico recente redige dados comuns de identificação e contato, preservando a fronteira entre pedidos.
- O roteamento de PII é fail-closed para NVIDIA público e Kilo Auto Free. OpenRouter só recebe conteúdo identificado como pessoal se o segredo `OPENROUTER_ZDR_ONLY=true` estiver definido após confirmação da configuração ZDR-only na conta. Groq só transcreve áudio com `GROQ_ZDR_ONLY=true`. Ambos os flags permanecem falsos por padrão e não foram configurados no Supabase principal.
- A detecção é determinística e cobre padrões comuns; não é DLP completo. Não declarar cobertura absoluta de dados pessoais em texto livre.
- Os testes usam `PF_SYNTHETIC_TEST_DATA` somente em fixtures sintéticas; a configuração de produção não inclui esse sinal.
- CI concluído no head `1ce06feea70e6b8ef04b32c737266238cf5ab676`: 64 testes unitários + 480 testes completos, todos aprovados; build, type-check Deno, testes do webhook, Python do print-agent e isolamento do preview também passaram. O teste adicional `safeCartContext` verifica que nome, endereço e bairro persistidos não entram no prompt legado.
- A auditoria visual/mobile anterior foi executada no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`. Como a tela de usuários recebeu depois um aviso visual de bloqueio por entregas pendentes, essa tela ainda precisa de uma verificação visual específica no head atual.
- Branch `feat/ai-autonomous-tool-loop-20261228` continua divergente de `main`: 772 commits à frente, 4 atrás, merge-base `a33aea781fc538fb5d06c77f8237d007aedef63b`. PR #42 permanece fechado sem merge.
- Nenhum merge, deploy Cloudflare, deploy de Edge Function ou reconfiguração de Evolution foi feito nesta etapa. A função WhatsApp de produção continua na versão 120.
## 19. Relatórios — consolidação e CSV — 2026-12-30

- A lógica de período, resumo financeiro, datas e CSV foi extraída para `src/domain/reports.js`, mantendo `app.js` apenas como handler de download.
- A suíte cobre calendário de São Paulo, vendas pagas, ticket médio, canais, pagamentos múltiplos, repasses e neutralização de fórmulas em CSV.
- O snapshot financeiro foi reconciliado em transação somente leitura com `pf_orders` e `pf_payments`: quantidade, total em centavos, turno, data do recebimento e valores por pedido coincidiram; nenhum dado foi alterado.
- A trilha de auditoria foi corrigida no Supabase principal pela migration `202612300006_complete_cancellation_audit_feed`: todos os cancelamentos ficam disponíveis e somente os eventos gerais não cancelatórios são limitados aos 300 mais recentes.
- Teste SQL sintético em transação confirmou preservação de cancelamento antigo diante de 305 eventos gerais; tudo foi revertido.
- CI no head `1ce06feea70e6b8ef04b32c737266238cf5ab676`: 64 testes unitários e 480 testes completos aprovados; build e validações do frontend passaram. Visual audit e browser mobile passaram no commit `b790d63c89b6d4d3d98bc2117ad48d885b3f356b`; commits posteriores mexeram apenas nos testes.
- A validação do arquivo efetivamente baixado em dispositivo/conta de teste e os cenários de reembolso continuam pendentes; nenhuma publicação de produção foi feita.


## 20. Fechamento de homologação e bloqueios operacionais — 2026-12-30

### Evidências aprovadas
- 64 testes unitários e 480 testes completos aprovados no head de código `1ce06feea70e6b8ef04b32c737266238cf5ab676`; zero falhas.
- Build do frontend, type-check Deno, testes do webhook, validação Python do print-agent e isolamento do preview passaram.
- Auditoria visual: 320×568, 390×844, 768×1024 e 1280×800 sem overflow horizontal ou erros JavaScript.
- Browser mobile: fluxos de mapa, pedido, carrinho, cancelamento e pagamento, além das telas administrativas, passaram nas resoluções testadas.
- Snapshot de relatórios reconciliado com tabelas de origem; auditoria de cancelamentos ampliada por migration 56.
- Testes SQL transacionais de caixa, impressão e cancelamentos executados com rollback; nenhum dado sintético ficou persistido.
- Validações adicionais em transações revertidas: catálogo (criar/editar produto), estoque (entrada, saída insuficiente e saldo esperado desatualizado), caixa (movimentação e guardas de fechamento) e impressão (lease/ack). Uma consulta final confirmou zero produtos, movimentos de caixa, jobs de impressão ou eventos de auditoria sintéticos persistidos.

### Bloqueios que impedem declarar 100% operacional
- A branch continua sem integração: 763 commits à frente e 4 atrás de `main`; PR #42 está fechado sem merge. Não promover nem fazer merge sem auditoria de integração e autorização.
- Frontend e Edge Functions não foram publicados nesta etapa. `pizza-flow-whatsapp` permanece na versão 120. Não fazer deploy sem autorização explícita.
- A fila de impressão no banco principal contém 11 trabalhos pendentes (10 cozinha, 1 pré-conta), criados entre 25 e 28/12/2026. Nenhum foi alterado. Não há perfil `print_agent` cadastrado.
- Existe um recebimento em dinheiro de delivery sem repasse confirmado no turno aberto; o fechamento foi corretamente bloqueado. Nenhum repasse ou turno foi alterado.
- Testes cloud ponta a ponta de caixa, catálogo, delivery, estoque, mesas e usuários dependem de contas Auth dedicadas; não criar contas nem mudar dados reais sem janela/credenciais autorizadas.
- Impressão física depende de Windows e impressora USB disponíveis.
- WhatsApp ainda exige smoke test real dos provedores sem PII e decisão do coordenador sobre manter ou remover handoff humano. A diretriz anterior de autonomia 100% conflita com a opção atual de atendimento humano; não alterar sem decisão.
- Não provisionar projeto/branch/compute Supabase adicional. O projeto principal segue com 56 migrations.



## 21. Publicação controlada do webhook e Edge Functions — 2026-12-30

- Antes da publicação, a IA estava habilitada em `private.pf_config`; foi desativada e a leitura posterior confirmou `enabled=false`, mantendo `test_mode=false`.
- A instância Evolution `pizzaflow` foi atualizada e relida. A configuração verificada usa URL da Edge Function correta, eventos `MESSAGES_UPSERT` e `SEND_MESSAGE`, chave pública Supabase em `apikey` e segredo próprio em `x-pf-webhook-secret`; não existe `Authorization` customizado.
- Publicadas `pizza-flow-whatsapp` v121 e `pizza-flow-admin` v39 no projeto principal. Ambas ACTIVE, mantendo a política anterior `verify_jwt=false` com autenticação específica no handler.
- Smoke test sintético da função WhatsApp respondeu HTTP 200/`disabled`; nenhum evento sintético persistiu e nenhum pedido real foi criado. Logs confirmaram execução da v121 sem erro de autenticação da API key.
- CI no commit `55ecad19cb9946c16c6eb5b15fcbd1fff44dadd2`: Pizza Flow CI e Pizza Flow validation passaram, incluindo type-check Deno, testes webhook, testes completos e build estático.
- A IA permanece desligada até teste controlado com provedor e conversa real autorizada. Não declarar WhatsApp homologado apenas pelo smoke test.
- O frontend Cloudflare não foi publicado. Nenhum merge foi feito. Branch feature continua divergente de `main` (773 commits à frente, 4 atrás); não integrar sem auditoria e autorização específica.


## 22. Restauração de ações administrativas e delivery — 2026-12-30

- Auditoria estática do roteador SQL encontrou referências a helpers inexistentes: `pf_toggle_ai`, `pf_toggle_thread`, `pf_dispatch`, `pf_delivered`, `pf_failed` e `pf_pickup_pay`.
- Migrations `202612300007_restore_ai_control_helpers.sql` e `202612300008_restore_delivery_action_helpers.sql` aplicadas no projeto Supabase principal. A ativação da IA valida Evolution, segredo, provedor/modelo principal e fallback.
- Ações de delivery restauradas com validação de caixa, motorista, fulfillment, pagamento e redispatch. Retirada/consumo local não cobram taxa residencial.
- Dry-run transacional passou para todas as ações. O rollback confirmou zero pedidos, pagamentos, jobs de impressão, eventos de auditoria ou requisições sintéticas persistidos; IA permaneceu desligada.
- Auditoria final de referências SQL confirmou que todos os helpers chamados por `private.pf_action` existem. O projeto principal está saudável e registra 58 migrations.

- Avaliação sintética interna NVIDIA: turno de conversa no endpoint de laboratório retornou HTTP 200 do provedor, `modelUsed=true` e atualizou o carrinho fictício com pizza média de calabresa. Não houve persistência de pedido nem envio pelo WhatsApp.


## Isolamento do modo de homologação WhatsApp — 2026-12-30

- Migration `202612300009_add_test_sender_allowlist.sql` adiciona `private.pf_config.test_numbers`, lista dedicada de números normalizados autorizados durante `test_mode`.
- Edge Function `pizza-flow-whatsapp` v123 aplica bloqueio fail-closed antes de enfileirar mensagens: allowlist vazia ou remetente não autorizado não segue para a IA.
- Configuração atual: IA habilitada somente em modo de teste, com um único remetente autorizado; confirmação/persistência de pedidos reais permanece desativada.
- Teste sintético de remetente não autorizado retornou HTTP 200 e `test_sender_blocked`; nenhum pedido foi criado.
- GitHub CI e validação passaram no commit `8b0eaf6678ee6ddd407e2d44f39b77afadd48aa7`. A conversa real autorizada aguarda a primeira mensagem do número de homologação.
