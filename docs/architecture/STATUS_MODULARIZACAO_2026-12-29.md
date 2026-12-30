# Estado técnico da modularização — auditoria de 29/12/2026

## Resumo

A branch contém a primeira extração de regras de domínio e páginas para `src/`, além de documentação arquitetural e testes automatizados. A modularização, porém, ainda é parcial: o aplicativo principal continua concentrando a maior parte da interface em `app.js`.

## Evidências verificadas

- `app.js` possui aproximadamente 130 KB e importa somente `src/interface/pages/dashboard.js` entre os módulos de página.
- `src/interface/pages/` contém os dez módulos de página: dashboard, mesas, caixa, catálogo, estoque, delivery, usuários, impressão, relatórios e WhatsApp.
- Os outros nove módulos de página existem, mas ainda não são importados pelo router principal. Não devem ser considerados integrados apenas por existirem.
- Foram encontrados caminhos de importação incorretos em `tables.js`, `cash.js` e `users.js`: usavam `../domain/` quando a localização exige `../../domain/`. Os quatro caminhos incorretos encontrados em `tables.js`, `cash.js`, `users.js` e `reports.js` foram corrigidos.
- Foi criado `test/page-modules.test.js`, que importa estaticamente os dez módulos e verifica se cada um exporta `render()`. Esse teste faz a resolução real dos imports e evita que caminhos quebrados passem despercebidos por uma simples verificação de sintaxe. A primeira execução encontrou o caminho incorreto de `reports.js`; após a correção, a suíte passou.
- `core.js` já importa módulos de domínio e atua como camada de compatibilidade/orquestração; isso não comprova que toda a lógica duplicada do gateway e das Edge Functions tenha sido eliminada.
- `src/application/` contém `cart.js`; checkout, WhatsApp e IA ainda não foram extraídos para módulos próprios.
- A suíte mobile do commit anterior concluiu com sucesso, incluindo a navegação da área WhatsApp redesenhada.
- A suíte completa após as correções concluiu com sucesso: 364 testes aprovados, 0 falhas. Os workflows de validação e build também passaram.
- A auditoria visual passou em 320×568, 390×844, 768×1024 e 1280×800: 33 capturas por resolução, sem overflow horizontal ou erros JavaScript não tratados.
- O teste de navegador móvel concluiu com sucesso no commit de código `d5209fa8`; uma repetição foi iniciada após atualizações exclusivamente documentais.
- O job de smoke real NVIDIA foi ignorado porque a credencial não estava disponível no ambiente CI; portanto, não há confirmação de chamada real aos provedores NVIDIA, OpenRouter ou Kilo.

## Estado por camada

| Camada | Estado observado | Próximo trabalho |
|---|---|---|
| Domínio | Módulos extraídos para catálogo, pedidos, caixa, delivery, mesas, usuários, impressão, configurações, conversas e auditoria | Conferir paridade com `core.js`, gateway e Edge Functions |
| Aplicação | Carrinho conversacional extraído | Definir e extrair casos de uso sem duplicar a lógica do runtime WhatsApp |
| Interface | Dez módulos de página existem; dashboard é o único importado pelo `app.js` | Migrar uma página por vez, preservar ações e contratos, testar regressões |
| Infraestrutura | Integrações ainda distribuídas entre `cloud.js`, `server/` e Supabase | Mapear contratos e consolidar adaptadores gradualmente |
| Testes | Suíte Node, Deno, build e teste mobile no CI | Adicionar testes de renderização e contratos para cada página/domínio |

## Plano imediato

1. Aguardar CI do commit que adiciona o teste de importação das páginas.
2. Se aprovado, criar testes de renderização por página com fixtures sintéticas e ações mockadas.
3. Integrar uma página por vez ao router principal. Não trocar todas de uma vez.
4. Antes de cada migração, comparar a implementação antiga com a nova: permissões, filtros, ações, estados vazios, erros, responsividade e integrações.
5. Mapear e testar duplicações entre `src/domain/`, `core.js`, `server/gateway.js` e `supabase/functions/_shared/` antes de remover qualquer implementação.
6. Revisar a documentação arquitetural para refletir apenas o que está realmente integrado.

## Segurança e produção

- Esta etapa altera somente a branch de desenvolvimento.
- Nenhuma migration foi aplicada em produção.
- Nenhuma Edge Function foi publicada.
- Evolution API permanece sem alterações.
- Não houve merge ou deploy.
