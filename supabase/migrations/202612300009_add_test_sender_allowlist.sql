-- Dedicated sender allowlist for safe WhatsApp homologation.
-- The webhook only consults this list while test_mode is enabled.
alter table private.pf_config
  add column if not exists test_numbers text[] not null default '{}';

do $migration$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'private.pf_config'::regclass
       and conname = 'pf_test_numbers_valid'
  ) then
    alter table private.pf_config
      add constraint pf_test_numbers_valid
      check (
        cardinality(test_numbers) <= 10
        and (
          cardinality(test_numbers) = 0
          or array_to_string(test_numbers, ',') ~ '^[0-9]{8,16}(,[0-9]{8,16}){0,9}$'
        )
      );
  end if;
end
$migration$;

comment on column private.pf_config.test_numbers is
  'Normalized phone numbers allowed to contact the WhatsApp agent while test_mode is enabled.';
