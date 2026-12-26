# Pizza Flow — gestão de pizzarias

Sistema web responsivo com temas claro/escuro, PDV, garçom, administração, estoque, delivery, IA e impressão USB. O Supabase Pizzaria está ligado ao código por chave publicável e autenticação individual.

## Publicação oficial — Cloudflare Workers
O frontend é publicado na Cloudflare Pages, a partir do repositório ivandoplay/pizzaria-gestao-v2, branch main. Build: `npm run build`; diretório de saída: `dist`; Node.js 22. O build copia apenas arquivos públicos; scripts, SQL, testes e backend local não são publicados. O Supabase permanece responsável pelo banco, autenticação e Edge Functions. Nunca cadastre chaves service_role ou chaves dos provedores de IA no frontend. O primeiro acesso utiliza a conta Auth preexistente no Supabase Pizzaria. A integração anterior com a Vercel não é destino de produção e seus checks não comprovam publicação na Cloudflare.

## Demonstrativo
Node.js 22: npm run demo e abra http://127.0.0.1:3000/?demo=1. No site publicado acrescente ?demo=1 para simulação local sem banco. Não use esse modo para vendas reais. npm test e npm run build verificam regras e empacotamento.

## Ativação
- Crie contas individuais no painel Acessos.
- Ajuste catálogo, bairros, preços e estoque; faça teste de operação.
- Instale o agente USB: [manual](print-agent/README.md).
- Configure e teste WhatsApp: [integrações](docs/whatsapp.md).
- Confira [auditoria e critérios de produção](docs/auditoria.md).

Banco é fonte de verdade. Operações usam UUID de idempotência, transações SQL e autorização por perfil. A interface consulta estado periodicamente; não grava vendas localmente no modo nuvem. O servidor Node antigo é somente laboratório e não deve ser exposto.
