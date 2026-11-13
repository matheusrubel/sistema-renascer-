-- Validações no banco para atividades e turmas (antes só a tela exigia).
-- Aplicar no SQL Editor depois da 014. É segura para repetir.
--   1. Retirar participante da turma exige o motivo.
--   2. Cancelar encontro exige o motivo.
--   3. Registrar frequência devolve erro claro (em vez de gravar 0 registros em silêncio) quando
--      o encontro não existe ou não é acessível, ou quando alguma pessoa não participava da turma na data.

create or replace function public.atualizar_participantes_turma(
  p_turma uuid,
  p_adicionar uuid[],
  p_remover uuid[],
  p_motivo text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not (select public.pode_gerir_turmas()) then
    raise exception 'Somente a coordenação e a recepção alteram os participantes.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_remover), 0) > 0 and nullif(trim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Informe o motivo da saída do participante.' using errcode = '23514';
  end if;

  update public.turma_participantes
  set data_saida = current_date, motivo_saida = nullif(trim(p_motivo), '')
  where turma_id = p_turma and data_saida is null
    and pessoa_atendida_id = any (coalesce(p_remover, '{}'::uuid[]));

  insert into public.turma_participantes (turma_id, pessoa_atendida_id)
  select p_turma, x
  from unnest(coalesce(p_adicionar, '{}'::uuid[])) as x
  where exists (select 1 from public.pessoas_atendidas p where p.id = x and p.status = 'ativo')
    and not exists (
      select 1 from public.turma_participantes tp
      where tp.turma_id = p_turma and tp.pessoa_atendida_id = x and tp.data_saida is null
    );
end;
$$;

create or replace function public.marcar_encontro(p_encontro uuid, p_status text, p_motivo text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_status not in ('realizado', 'cancelado') then
    raise exception 'Situação inválida.' using errcode = '22023';
  end if;
  if p_status = 'cancelado' and nullif(trim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Informe o motivo do cancelamento.' using errcode = '23514';
  end if;
  update public.encontros
  set status = p_status, motivo_cancelamento = case when p_status = 'cancelado' then nullif(trim(p_motivo), '') end
  where id = p_encontro;
  if not found then
    raise exception 'Encontro não encontrado ou sem acesso.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.registrar_frequencia(p_encontro uuid, p_itens jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total integer;
  v_enviados integer;
begin
  if not exists (select 1 from public.encontros where id = p_encontro) then
    raise exception 'Encontro não encontrado ou sem acesso.' using errcode = '42501';
  end if;

  select count(*) into v_enviados
  from jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) as i
  where (i->>'presente') is not null;

  with gravados as (
    insert into public.frequencias (encontro_id, pessoa_atendida_id, presente, justificativa)
    select e.id, (i->>'pessoa_id')::uuid, (i->>'presente')::boolean,
           case when (i->>'presente')::boolean then null else nullif(trim(i->>'justificativa'), '') end
    from public.encontros e
    cross join jsonb_array_elements(coalesce(p_itens, '[]'::jsonb)) as i
    where e.id = p_encontro
      and (i->>'presente') is not null
      and exists (
        select 1 from public.turma_participantes tp
        where tp.turma_id = e.turma_id
          and tp.pessoa_atendida_id = (i->>'pessoa_id')::uuid
          and tp.data_entrada <= e.data
          and (tp.data_saida is null or tp.data_saida > e.data)
      )
    on conflict (encontro_id, pessoa_atendida_id) do update set
      presente = excluded.presente,
      justificativa = excluded.justificativa,
      atualizado_por = (select auth.uid()),
      atualizado_em = now()
    returning 1
  )
  select count(*) into v_total from gravados;

  -- Desfaz tudo se alguma pessoa enviada não participava da turma na data do encontro.
  if v_total < v_enviados then
    raise exception 'Há pessoas que não participavam desta turma na data do encontro.' using errcode = '23514';
  end if;
  return v_total;
end;
$$;

notify pgrst, 'reload schema';
