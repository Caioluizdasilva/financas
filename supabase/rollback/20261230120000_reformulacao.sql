-- Desfaz a migração 20261230120000 sem mexer nos lançamentos feitos depois dela.
begin;
drop trigger if exists financas_guard_moto on public.user_data;
drop function if exists public.financas_guard_moto();
drop function if exists public.financas_can_use_moto(uuid);
update public.profiles p set module_access = b.module_access
  from financas_backup.profiles_20261230 b where b.user_id = p.user_id;
commit;

-- SÓ SE for preciso voltar os dados financeiros ao dia da cópia (perde o que foi
-- lançado depois). Troque o e-mail e execute separadamente, uma conta por vez:
-- update public.user_data d set state = b.state, updated_at = now()
--   from financas_backup.user_data_20261230 b, auth.users u
--   where b.user_id = d.user_id and u.id = d.user_id and u.email = 'EMAIL_DA_CONTA';

-- Quando a versão nova estiver estável, apague as cópias (não guarde dados pessoais sem necessidade):
-- drop schema financas_backup cascade;
