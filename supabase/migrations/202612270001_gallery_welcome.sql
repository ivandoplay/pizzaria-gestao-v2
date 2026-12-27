-- Gallery multi-imagem + mensagem inicial configurável
create table if not exists private.pf_gallery (
  id bigserial primary key,
  mime text not null check (mime in ('image/jpeg','image/png')),
  data text not null check (length(data) <= 800000),
  legend text not null default '' check (char_length(legend) <= 120),
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table private.pf_gallery enable row level security;
revoke all on private.pf_gallery from public, anon, authenticated;

-- Migrar imagem única existente para galeria (se houver)
insert into private.pf_gallery (mime, data, legend, sort)
select mime, data, 'Cardápio principal', 0 from private.pf_menu_media where id
on conflict do nothing;

-- Funções
create or replace function public.pf_gallery_list() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'mime',mime,'data',data,'legend',legend,'sort',sort,'updated_at',updated_at) order by sort, id), '[]'::jsonb) from private.pf_gallery
$$;
revoke all on function public.pf_gallery_list() from public, anon;
grant execute on function public.pf_gallery_list() to authenticated, service_role;

create or replace function public.pf_gallery_add(p_mime text, p_data text, p_legend text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n int; nid bigint;
begin
  if p_mime not in ('image/jpeg','image/png') then raise exception 'Formato inválido'; end if;
  if length(p_data) > 800000 then raise exception 'Imagem muito grande'; end if;
  select count(*) into n from private.pf_gallery;
  if n >= 8 then raise exception 'Limite de 8 imagens'; end if;
  insert into private.pf_gallery (mime, data, legend, sort) values (p_mime, p_data, coalesce(p_legend,''), n) returning id into nid;
  return jsonb_build_object('id', nid);
end $$;
revoke all on function public.pf_gallery_add(text,text,text) from public, anon;
grant execute on function public.pf_gallery_add(text,text,text) to authenticated;

create or replace function public.pf_gallery_remove(p_id bigint) returns void
language plpgsql security definer set search_path='' as $$
begin
  delete from private.pf_gallery where id = p_id;
  if not found then raise exception 'Imagem não encontrada'; end if;
end $$;
revoke all on function public.pf_gallery_remove(bigint) from public, anon;
grant execute on function public.pf_gallery_remove(bigint) to authenticated;

create or replace function public.pf_gallery_update(p_id bigint, p_legend text, p_sort int) returns void
language plpgsql security definer set search_path='' as $$
begin
  update private.pf_gallery set legend = coalesce(p_legend, legend), sort = coalesce(p_sort, sort), updated_at = now() where id = p_id;
  if not found then raise exception 'Imagem não encontrada'; end if;
end $$;
revoke all on function public.pf_gallery_update(bigint,text,int) from public, anon;
grant execute on function public.pf_gallery_update(bigint,text,int) to authenticated;

-- Mensagem inicial fica em pf_config.settings->welcome_message (jsonb), sem coluna nova
-- pf_menu_media_get mantém compatibilidade: retorna primeira da galeria se existir
create or replace function public.pf_menu_media_get() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(
    (select jsonb_build_object('mime', mime, 'data', data) from private.pf_gallery order by sort, id limit 1),
    (select jsonb_build_object('mime', mime, 'data', data) from private.pf_menu_media where id),
    'null'::jsonb)
$$;
revoke all on function public.pf_menu_media_get() from public, anon, authenticated;
grant execute on function public.pf_menu_media_get() to service_role;
