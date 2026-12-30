-- Finanças · reformulação (dez/2026)
-- Não apaga nem altera registros financeiros. Pode ser executada mais de uma vez.
-- Para desfazer: supabase/rollback/20261230120000_reformulacao.sql
begin;

-- 1. Cópia de segurança fora da API pública. Se a conta for excluída, a cópia dela
--    também é (on delete cascade), para a exclusão valer em todas as camadas.
create schema if not exists financas_backup;
revoke all on schema financas_backup from public, anon, authenticated;
create table if not exists financas_backup.user_data_20261230 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null, updated_at timestamptz not null, copied_at timestamptz not null default now()
);
create table if not exists financas_backup.profiles_20261230 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null, module_access jsonb not null, copied_at timestamptz not null default now()
);
alter table financas_backup.user_data_20261230 enable row level security;
alter table financas_backup.profiles_20261230 enable row level security;
insert into financas_backup.user_data_20261230(user_id,state,updated_at)
  select user_id,state,updated_at from public.user_data on conflict (user_id) do nothing;
-- 2. Minha Moto passa a exigir autorização (module_access.moto = true). Continua
--    liberada para quem já tem abastecimentos, empréstimos, reserva ou despesas da moto.
--    Só vale na primeira execução, para não desfazer escolhas posteriores do administrador.
with first_run as (
  insert into financas_backup.profiles_20261230(user_id,role,module_access)
  select user_id,role,module_access from public.profiles
  where not exists (select 1 from financas_backup.profiles_20261230)
  returning user_id
)
update public.profiles p
set module_access = p.module_access || jsonb_build_object('moto', exists (
  select 1 from public.user_data d where d.user_id = p.user_id and (
    d.state @? '$.fuelRecords[*]' or d.state @? '$.motoUses[*]'
    or d.state @? '$.months.*.motoReserva ? (@ > 0)'
    or d.state @? '$.months.*.*[*].cat ? (@ starts with "Moto")')
))
from first_run f where f.user_id = p.user_id;

create or replace function public.financas_can_use_moto(target uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select module_access->'moto' = 'true'::jsonb from public.profiles where user_id = target), false); $$;

-- Quem não tem autorização não cria nem altera registros da moto, mesmo chamando a
-- API direto. O que já existia é mantido como estava; o resto dos dados salva normalmente.
create or replace function public.financas_guard_moto()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare previous jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or public.financas_can_use_moto(new.user_id) then return new; end if;
  if tg_op = 'UPDATE' then previous := old.state; end if;
  new.state := new.state || jsonb_build_object(
    'fuelRecords', coalesce(previous->'fuelRecords', '[]'::jsonb),
    'motoUses', coalesce(previous->'motoUses', '[]'::jsonb));
  if jsonb_typeof(new.state->'profile') = 'object' then
    new.state := jsonb_set(new.state, '{profile}', (new.state->'profile') - 'moto'
      || case when previous->'profile' ? 'moto' then jsonb_build_object('moto', previous->'profile'->'moto') else '{}'::jsonb end);
  end if;
  if jsonb_typeof(new.state->'months') = 'object' and new.state->'months' <> '{}'::jsonb then
    new.state := jsonb_set(new.state, '{months}', (
      select jsonb_object_agg(key, case when jsonb_typeof(value) = 'object'
        then value || jsonb_build_object('motoReserva', coalesce(previous->'months'->key->'motoReserva', '0'::jsonb)) else value end)
      from jsonb_each(new.state->'months')));
  end if;
  return new;
end; $$;
drop trigger if exists financas_guard_moto on public.user_data;
create trigger financas_guard_moto before insert or update of state on public.user_data
  for each row execute function public.financas_guard_moto();

-- 3. Excluir um administrador não apaga os artigos que ele publicou; só remove a autoria.
alter table public.education_posts alter column author_id drop not null;
alter table public.education_posts drop constraint if exists education_posts_author_id_fkey;
alter table public.education_posts add constraint education_posts_author_id_fkey
  foreign key (author_id) references auth.users(id) on delete set null;

-- 4. Não deixa o sistema sem administrador.
create or replace function public.set_financas_user_role(target_user uuid,new_role text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_financas_master() then raise exception 'Acesso restrito ao administrador master'; end if;
  if new_role not in ('common','master') then raise exception 'Perfil inválido'; end if;
  if new_role = 'common' and not exists (select 1 from public.profiles where role='master' and user_id <> target_user)
    then raise exception 'Este é o único administrador'; end if;
  update public.profiles set role=new_role where user_id=target_user;
end; $$;

-- 5. Privilégios mínimos. O RLS já protegia os dados; isto fecha o que não é usado.
revoke all on public.user_data, public.profiles, public.education_posts from anon;
revoke all on public.user_data, public.profiles, public.education_posts from authenticated;
grant select, insert, update on public.user_data to authenticated;
grant select on public.profiles to authenticated;
grant update(display_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.education_posts to authenticated;
grant select, insert, update, delete on public.user_data, public.profiles, public.education_posts to service_role;
revoke execute on function public.sync_financas_profile(), public.financas_guard_moto(), public.financas_can_use_moto(uuid) from public, anon, authenticated;
revoke execute on function public.is_financas_master(), public.touch_financas_last_seen(), public.set_financas_user_role(uuid,text) from public, anon;
grant execute on function public.is_financas_master(), public.touch_financas_last_seen(), public.set_financas_user_role(uuid,text) to authenticated;
commit;
