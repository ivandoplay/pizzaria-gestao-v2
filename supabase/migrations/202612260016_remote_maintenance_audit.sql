create table if not exists private.pf_maintenance_audit (
 id bigint generated always as identity primary key,
 occurred_at timestamptz not null default now(),
 action text not null,
 source text not null,
 detail jsonb not null default '{}'::jsonb
);
alter table private.pf_maintenance_audit enable row level security;
revoke all on private.pf_maintenance_audit from public,anon,authenticated;
