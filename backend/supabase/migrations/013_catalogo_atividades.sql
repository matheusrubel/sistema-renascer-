-- Catálogo de atividades gerenciável pela coordenação e pela recepção.
-- Aplicar no SQL Editor do Supabase depois da migration 012. É segura para repetir.
--
-- ATENÇÃO: as atividades criadas na migration 001 (Judô, Informática, grupos GAC/GAA/GAF etc.)
-- são apenas DADOS DE TESTE. Em produção, o Instituto cadastra as atividades definitivas pela
-- tela "Atividades e turmas > Catálogo de atividades" e desativa as de teste.

-- 1. Nome único sem diferenciar maiúsculas e com tamanho válido -----------------------------
create unique index if not exists catalogo_atividades_nome_lower_idx
  on public.catalogo_atividades (lower(trim(nome)));

alter table public.catalogo_atividades drop constraint if exists catalogo_atividades_nome_tamanho;
alter table public.catalogo_atividades add constraint catalogo_atividades_nome_tamanho
  check (length(trim(nome)) between 2 and 120);

-- 2. Coordenação e recepção veem todas (inclusive desativadas), criam e alteram ------------
-- Nunca apagam: atividades antigas continuam ligadas a turmas e cadastros existentes.
drop policy if exists "gestao le todas as atividades" on public.catalogo_atividades;
create policy "gestao le todas as atividades" on public.catalogo_atividades
for select to authenticated using ((select public.pode_gerir_turmas()));

drop policy if exists "gestao cria atividades" on public.catalogo_atividades;
create policy "gestao cria atividades" on public.catalogo_atividades
for insert to authenticated with check ((select public.pode_gerir_turmas()));

drop policy if exists "gestao altera atividades" on public.catalogo_atividades;
create policy "gestao altera atividades" on public.catalogo_atividades
for update to authenticated
using ((select public.pode_gerir_turmas())) with check ((select public.pode_gerir_turmas()));

-- 3. Quem não enxerga atividades desativadas (educador) continua vendo o nome nas suas turmas -
create or replace function public.nome_atividade(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$ select a.nome from public.catalogo_atividades a where a.id = p_id; $$;

revoke all on function public.nome_atividade(uuid) from public;
grant execute on function public.nome_atividade(uuid) to authenticated;

create or replace function public.listar_turmas_detalhadas()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id,
    'nome', t.nome,
    'atividade_id', t.atividade_id,
    'atividade', public.nome_atividade(t.atividade_id),
    'dias_semana', t.dias_semana,
    'hora_inicio', t.hora_inicio,
    'hora_fim', t.hora_fim,
    'local', t.local,
    'data_inicio', t.data_inicio,
    'data_fim', t.data_fim,
    'status', t.status,
    'educadores', (
      select coalesce(jsonb_agg(jsonb_build_object('user_id', te.usuario_id, 'nome', public.nome_profissional(te.usuario_id))
                               order by public.nome_profissional(te.usuario_id)), '[]'::jsonb)
      from public.turma_educadores te where te.turma_id = t.id
    ),
    'participantes', (
      select count(*) from public.turma_participantes tp where tp.turma_id = t.id and tp.data_saida is null
    )
  ) order by t.status, t.nome), '[]'::jsonb)
  from public.turmas t;
$$;

-- 4. Criar, renomear e desativar --------------------------------------------------------------
create or replace function public.salvar_atividade(p_id uuid, p_nome text, p_ativo boolean)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_turmas()) then
    raise exception 'Somente a coordenação e a recepção gerenciam as atividades.' using errcode = '42501';
  end if;
  if length(v_nome) < 2 then
    raise exception 'Informe o nome da atividade.' using errcode = '23514';
  end if;

  if p_id is null then
    insert into public.catalogo_atividades (nome, ativo) values (v_nome, coalesce(p_ativo, true))
    returning id into v_id;
  else
    update public.catalogo_atividades set nome = v_nome, ativo = coalesce(p_ativo, ativo)
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Atividade não encontrada.' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
exception
  when unique_violation then
    raise exception 'Já existe uma atividade com este nome.' using errcode = '23505';
end;
$$;

revoke all on function public.salvar_atividade(uuid, text, boolean) from public;
grant execute on function public.salvar_atividade(uuid, text, boolean) to authenticated;

notify pgrst, 'reload schema';
