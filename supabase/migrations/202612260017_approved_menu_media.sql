alter table private.pf_config add column if not exists menu_media_available boolean not null default false;
create table if not exists private.pf_menu_media(id boolean primary key default true check(id), mime text not null check(mime in ('image/jpeg','image/png')), data text not null check(length(data)<=800000), updated_at timestamptz not null default now());
alter table private.pf_menu_media enable row level security;
revoke all on private.pf_menu_media from public,anon,authenticated;
create or replace function public.pf_menu_media_set(p_mime text,p_data text) returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_role('admin');
 if p_data is null then delete from private.pf_menu_media where id;update private.pf_config set menu_media_available=false where id;
 else
 if p_mime not in ('image/jpeg','image/png') or length(p_data) not between 24 and 800000 or p_data !~ '^[A-Za-z0-9+/]+={0,2}$' or (p_mime='image/jpeg' and left(p_data,4)<>'/9j/') or (p_mime='image/png' and left(p_data,11)<>'iVBORw0KGgo') then raise exception 'Imagem inválida: use PNG ou JPEG até 600 KB';end if;
 insert into private.pf_menu_media(id,mime,data) values(true,p_mime,p_data) on conflict(id) do update set mime=excluded.mime,data=excluded.data,updated_at=now();
 update private.pf_config set menu_media_available=true where id;
 end if;
 insert into public.pf_audit(actor,action,detail) values(auth.uid(),'menu_media',jsonb_build_object('configured',p_data is not null));
end $$;
revoke all on function public.pf_menu_media_set(text,text) from public,anon;
grant execute on function public.pf_menu_media_set(text,text) to authenticated;
create or replace function public.pf_menu_media_get() returns jsonb language sql stable security definer set search_path='' as $$ select coalesce((select jsonb_build_object('mime',mime,'data',data) from private.pf_menu_media where id),'null'::jsonb) $$;
revoke all on function public.pf_menu_media_get() from public,anon,authenticated;
grant execute on function public.pf_menu_media_get() to service_role;
