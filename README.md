# Pizza Flow v0.5 — gestão de pizzarias

Sistema web responsivo com temas claro/escuro, PDV, garçom, administração, estoque, delivery, IA e impressão USB. O Supabase Pizzaria está ligado ao código por chave publicável e autenticação individual.

## Publicar na Vercel
Importe ivandoplay/pizzaria-gestao-v2, branch main. Framework Other. Build: node scripts/build.mjs; saída: dist. A configuração versionada define esses parâmetros. O build copia apenas arquivos públicos; scripts, SQL, testes e backend local não são publicados. Não cadastre chave service_role na Vercel. O primeiro acesso utiliza a conta Auth preexistente no Supabase Pizzaria.

## Demonstrativo
Node.js 22: npm run demo e abra http://127.0.0.1:3000/?demo=1. No site publicado acrescente ?demo=1 para simulação local sem banco. Não use esse modo para vendas reais. npm test e npm run build verificam regras e empacotamento.

## Ativação
- Crie contas individuais no painel Acessos.
- Ajuste catálogo, bairros, preços e estoque; faça teste de operação.
- Instale o agente USB: [manual](print-agent/README.md).
- Configure e teste WhatsApp: [integrações](docs/whatsapp.md).
- Confira [auditoria e critérios de produção](docs/auditoria.md).

Banco é fonte de verdade. Operações usam UUID de idempotência, transações SQL e autorização por perfil. A interface consulta estado periodicamente; não grava vendas localmente no modo nuvem. O servidor Node antigo é somente laboratório e não deve ser exposto.
