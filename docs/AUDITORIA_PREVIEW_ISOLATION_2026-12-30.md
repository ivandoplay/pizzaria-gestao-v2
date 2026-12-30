# Auditoria de isolamento dos previews Cloudflare Pages

Data: 30/12/2026

## Descoberta

O projeto Cloudflare Pages `forno-gestao` usa `main` como branch de produção e permite previews para todas as outras branches. A configuração consultada informa que o ambiente de preview não tem variáveis próprias configuradas.

O frontend possui URL e chave publicável do Supabase no arquivo `cloud.js`. A chave publicável não é um segredo, mas o frontend autentica usuários e chama RPCs protegidas. Antes desta correção, `cloudMode` era ativado por padrão em páginas Pages sem a meta `pf-runtime`. Portanto, um preview de branch podia usar o backend de produção se alguém entrasse com uma sessão administrativa.

## Correção aplicada na branch

- `scripts/build.mjs` identifica builds Cloudflare Pages usando `CF_PAGES=1`.
- Para qualquer branch diferente de `main` — inclusive quando o nome da branch não puder ser lido — o build injeta `<meta name="pf-preview" content="true">` no `dist/index.html`.
- `app.js` reconhece essa marca e força o modo demo, sem autenticar nem enviar operações ao Supabase.
- Builds da branch `main` não recebem a marca e preservam o comportamento de produção.
- A workflow `Pizza Flow validation` verifica as duas condições: branch de preview marcada como demo-only e build `main` sem a marca.

A documentação oficial do Cloudflare confirma que `CF_PAGES` e `CF_PAGES_BRANCH` são variáveis injetadas durante o build e que previews são ambientes/URLs separados da produção:
- https://developers.cloudflare.com/pages/configuration/build-configuration/
- https://developers.cloudflare.com/pages/configuration/preview-deployments/

## Estado e cautelas

- O preview anterior, commit `31d9bbf`, foi publicado antes da correção. Seu URL hash antigo não deve ser usado para testes interativos.
- Novo preview publicado com sucesso em 30/12/2026, deployment `91c50d6a-d19b-4cde-82b4-e1e07650f675`, commit `e9b0859`, ambiente `preview`.
- O log real do build registrou `Pizza Flow: static cloud bundle ready (preview: demo-only)`, confirmando que o build da branch recebeu o modo demo.
- O alias `https://feat-ai-autonomous-tool-loop.forno-gestao.pages.dev` aponta para a versão isolada.
- Nenhuma operação de negócio foi executada contra o Supabase durante esta auditoria.
- Nenhuma migration, Edge Function ou configuração de produção foi alterada.
- O preview antigo não foi apagado nem teve acesso alterado nesta etapa.

## Próxima verificação

Após o build do novo commit:
1. Confirmar que o deployment tem ambiente `preview`.
2. Confirmar que `dist/index.html` publicado contém `pf-preview=true`.
3. Confirmar que o frontend abre em modo demo e não faz chamadas de autenticação/RPC ao Supabase.
4. O preview de branch agora pode ser usado para avaliação visual e interação com dados fictícios. Não usar o hash antigo `149efb15`, publicado antes da correção; o alias da branch é o endereço atualizado.
