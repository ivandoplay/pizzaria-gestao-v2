# PIZZA FLOW - Tabelas do Banco de Dados (Supabase)

## pf_products
Catálogo de produtos da pizzaria.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| id | integer | ID do produto |
| name | text | Nome do produto |
| category | text | Categoria (Pizza, Bebida, Adicional) |
| precoP | numeric | Preço tamanho P |
| precoM | numeric | Preço tamanho M |
| precoG | numeric | Preço tamanho G |
| ativo | boolean | Produto ativo? |
| stock | integer | Estoque (null = ilimitado) |

## pf_gallery
Galeria de fotos do cardápio.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| id | boolean | ID fixo (true) |
| mime | text | Tipo MIME (image/jpeg, image/png) |
| data | text | Imagem em base64 |
| legend | text | Legenda da foto |
| sort | integer | Ordem de exibição |
| updated_at | timestamptz | Última atualização |

## pf_config
Configurações do sistema.

| Campo | Tipo | Descrição |
|-------|------|-----------|
| id | boolean | ID fixo (true) |
| provider | text | Provedor de IA (nvidia, gemini, groq) |
| fallback | text | Provedor fallback |
| model | text | Modelo de IA |
| instructions | text | Instruções do sistema |
| enabled | boolean | IA habilitada? |
| menu_media_available | boolean | Menu de mídia disponível? |

## Funções RPC

### pf_gallery_list()
Retorna todas as fotos da galeria em formato JSON.

### pf_menu_media_get()
Retorna a primeira foto do cardápio em formato JSON.

### pf_menu_media_set(p_mime, p_data)
Define a foto do cardápio (apenas authenticated).
