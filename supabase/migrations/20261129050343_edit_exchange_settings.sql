create function public.update_exchange_settings(p_id uuid, p_budget numeric, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then
    raise exception 'Sin acceso' using errcode = '42501';
  end if;

  if p_budget is null or p_budget not between 0 and 99999999.99 or p_budget <> round(p_budget, 2) then
    raise exception 'Ingresa un presupuesto válido en USD' using errcode = '22023';
  end if;
  if p_date is null or p_date not between date '0001-01-01' and date '9999-12-31' then
    raise exception 'Ingresa una fecha válida' using errcode = '22023';
  end if;

  update public.exchanges
  set budget = p_budget, event_date = p_date
  where id = p_id and owner = caller;
  if not found then
    raise exception 'Solo el organizador puede editar este intercambio' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.update_exchange_settings(uuid, numeric, date) from public, anon, authenticated;
grant execute on function public.update_exchange_settings(uuid, numeric, date) to authenticated;
