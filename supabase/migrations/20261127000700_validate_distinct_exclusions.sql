create or replace function public.set_exclusion(
  p_id uuid, p_giver uuid, p_recipient uuid, p_enabled boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exchanges;
begin
  select * into e from public.exchanges where id = p_id for update;
  if not found or auth.uid() is null or e.owner <> auth.uid() or e.drawn then
    raise exception 'Sin acceso o sorteo cerrado';
  end if;

  if p_giver is null or p_recipient is null or p_giver = p_recipient then
    raise exception 'Elige a dos personas distintas para la exclusión'
      using errcode = '22023';
  end if;

  if p_enabled then
    insert into public.exclusions(exchange_id, giver, recipient)
    values (p_id, p_giver, p_recipient)
    on conflict do nothing;
  else
    delete from public.exclusions
    where exchange_id = p_id and giver = p_giver and recipient = p_recipient;
  end if;
end;
$$;
