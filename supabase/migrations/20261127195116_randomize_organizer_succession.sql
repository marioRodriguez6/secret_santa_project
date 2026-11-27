create or replace function public.delete_my_account(p_confirmation text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Inicia sesión para borrar tu cuenta' using errcode = '42501';
  end if;
  if p_confirmation is distinct from 'soy grinch' then
    raise exception 'Escribe soy grinch para confirmar' using errcode = '22023';
  end if;

  -- Account deletions may otherwise lock each other's user rows during transfer.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('amigo-secreto:delete-my-account', 0)
  );

  perform id from auth.users where id = caller for update;
  if not found then
    return;
  end if;

  -- Serialize deleting accounts with actions that change the same exchanges.
  perform e.id
  from public.exchanges e
  where e.owner = caller or exists (
    select 1 from public.members m where m.exchange_id = e.id and m.user_id = caller
  )
  order by e.id
  for update;

  perform user_id from public.members where user_id = caller for update;

  -- Choose one active participant at random for each shared exchange.
  update public.exchanges e
  set owner = next_organizer.user_id
  from (
    select distinct on (m.exchange_id) m.exchange_id, m.user_id
    from public.members m
    join public.exchanges owned on owned.id = m.exchange_id and owned.owner = caller
    where m.user_id <> caller and not m.retired
    order by m.exchange_id, pg_catalog.random()
  ) next_organizer
  where e.id = next_organizer.exchange_id and e.owner = caller;

  delete from public.exchanges where owner = caller;
  delete from public.gifts where user_id = caller;
  delete from public.exclusions where giver = caller or recipient = caller;

  delete from public.members m using public.exchanges e
  where e.id = m.exchange_id and not e.drawn and m.user_id = caller;

  update public.members
  set user_id = gen_random_uuid(), name = 'Cuenta eliminada', retired = true
  where user_id = caller;

  delete from auth.users where id = caller;
end;
$$;
