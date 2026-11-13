-- Sistema Renascer | Módulo 4: atividades, turmas, frequência e diário
-- Aplicar no SQL Editor do Supabase depois da migration 011.
-- Decisões adotadas (recomendações aprovadas):
--   * novo perfil "educador": vê apenas as próprias turmas, sem acesso ao cadastro completo,
--     a atendimentos ou a dados sensíveis (recebe só nome, nascimento e autorização de imagem)
--   * coordenação e recepção montam as turmas; o educador registra frequência e diário
--   * frequência: presente ou ausente, com justificativa opcional
--   * a autorização de uso de imagem fica no cadastro; foto no diário só com pessoas autorizadas
-- Use apenas dados fictícios nos testes.

-- 1. Perfil educador -----------------------------------------------------------
alter table public.perfis_acesso drop constraint if exists perfis_acesso_papel_check;
alter table public.perfis_acesso add constraint perfis_acesso_papel_check
  check (papel in ('admin', 'recepcao', 'psicologo', 'assistente_social', 'educador'));

-- 2. Autorização de uso de imagem no cadastro --------------------------------------
-- null = ainda não informada; true = autoriza; false = não autoriza.
alter table public.consentimentos_cadastro add column if not exists autoriza_imagem boolean;

-- 3. Tabelas -----------------------------------------------------------------------
create table if not exists public.turmas (
  id uuid primary key default gen_random_uuid(),
  atividade_id uuid not null references public.catalogo_atividades (id) on delete restrict,
  nome text not null check (length(trim(nome)) between 2 and 120),
  -- 0 = domingo ... 6 = sábado
  dias_semana smallint[] not null default '{}'
    check (dias_semana <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  hora_inicio time,
  hora_fim time,
  local text,
  data_inicio date not null default current_date,
  data_fim date,
  status text not null default 'ativa' check (status in ('ativa', 'encerrada')),
  criado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (hora_inicio is null or hora_fim is null or hora_fim > hora_inicio),
  check (data_fim is null or data_fim >= data_inicio)
);

create table if not exists public.turma_educadores (
  turma_id uuid not null references public.turmas (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  criado_em timestamptz not null default now(),
  primary key (turma_id, usuario_id)
);
create index if not exists turma_educadores_usuario_idx on public.turma_educadores (usuario_id);

-- Vínculo com histórico: entrada e saída, sem apagar.
create table if not exists public.turma_participantes (
  id uuid primary key default gen_random_uuid(),
  turma_id uuid not null references public.turmas (id) on delete restrict,
  pessoa_atendida_id uuid not null references public.pessoas_atendidas (id) on delete restrict,
  data_entrada date not null default current_date,
  data_saida date,
  motivo_saida text,
  criado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  check (data_saida is null or data_saida >= data_entrada)
);
create unique index if not exists turma_participantes_ativo_idx
  on public.turma_participantes (turma_id, pessoa_atendida_id) where data_saida is null;
create index if not exists turma_participantes_pessoa_idx on public.turma_participantes (pessoa_atendida_id);

create table if not exists public.encontros (
  id uuid primary key default gen_random_uuid(),
  turma_id uuid not null references public.turmas (id) on delete restrict,
  data date not null,
  status text not null default 'realizado' check (status in ('realizado', 'cancelado')),
  motivo_cancelamento text,
  criado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  unique (turma_id, data)
);

create table if not exists public.frequencias (
  id uuid primary key default gen_random_uuid(),
  encontro_id uuid not null references public.encontros (id) on delete restrict,
  pessoa_atendida_id uuid not null references public.pessoas_atendidas (id) on delete restrict,
  presente boolean not null,
  justificativa text,
  registrado_por uuid not null default auth.uid() references auth.users (id),
  registrado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz,
  unique (encontro_id, pessoa_atendida_id)
);

create table if not exists public.diarios (
  encontro_id uuid primary key references public.encontros (id) on delete restrict,
  planejamento text,
  relato text,
  autor_id uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.diario_fotos (
  id uuid primary key default gen_random_uuid(),
  encontro_id uuid not null references public.encontros (id) on delete restrict,
  storage_path text not null,
  legenda text,
  sem_pessoas boolean not null default false,
  enviado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now()
);
create index if not exists diario_fotos_encontro_idx on public.diario_fotos (encontro_id);

create table if not exists public.diario_foto_pessoas (
  foto_id uuid not null references public.diario_fotos (id) on delete cascade,
  pessoa_atendida_id uuid not null references public.pessoas_atendidas (id) on delete restrict,
  primary key (foto_id, pessoa_atendida_id)
);

-- 4. Funções de apoio para as regras de acesso -----------------------------------------
create or replace function public.pode_gerir_turmas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public.papel_atual()) in ('admin', 'recepcao'), false);
$$;

create or replace function public.e_educador_da_turma(p_turma uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public.papel_atual()) = 'educador', false)
    and exists (
      select 1 from public.turma_educadores te
      where te.turma_id = p_turma and te.usuario_id = (select auth.uid())
    );
$$;

create or replace function public.pode_acessar_turma(p_turma uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.pode_gerir_turmas()) or (select public.e_educador_da_turma(p_turma));
$$;

create or replace function public.turma_do_encontro(p_encontro uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$ select e.turma_id from public.encontros e where e.id = p_encontro; $$;

create or replace function public.pode_acessar_encontro(p_encontro uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select public.pode_acessar_turma((select public.turma_do_encontro(p_encontro))));
$$;

create or replace function public.encontro_da_foto(p_foto uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$ select f.encontro_id from public.diario_fotos f where f.id = p_foto; $$;

create or replace function public.usuario_e_educador(p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.perfis_acesso p where p.user_id = p_usuario and p.papel = 'educador' and p.ativo);
$$;

-- Aceita o texto vindo do caminho do arquivo no Storage sem estourar em valores inválidos.
create or replace function public.pode_acessar_encontro_texto(p_texto text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  begin
    v_id := p_texto::uuid;
  exception when others then
    return false;
  end;
  return (select public.pode_acessar_encontro(v_id));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'pode_gerir_turmas()', 'e_educador_da_turma(uuid)', 'pode_acessar_turma(uuid)',
    'turma_do_encontro(uuid)', 'pode_acessar_encontro(uuid)', 'encontro_da_foto(uuid)',
    'usuario_e_educador(uuid)', 'pode_acessar_encontro_texto(text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Foto no diário só com pessoas que autorizaram o uso de imagem (autorização mais recente do cadastro).
create or replace function public.exigir_autorizacao_imagem()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select c.autoriza_imagem from public.consentimentos_cadastro c
    where c.pessoa_atendida_id = new.pessoa_atendida_id
    order by c.criado_em desc limit 1
  ) is not true then
    raise exception 'Esta pessoa não tem autorização de uso de imagem registrada no cadastro.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists diario_foto_pessoas_autorizacao on public.diario_foto_pessoas;
create trigger diario_foto_pessoas_autorizacao
before insert on public.diario_foto_pessoas
for each row execute function public.exigir_autorizacao_imagem();

-- 5. Segurança em nível de linha ---------------------------------------------------------
alter table public.turmas enable row level security;
alter table public.turma_educadores enable row level security;
alter table public.turma_participantes enable row level security;
alter table public.encontros enable row level security;
alter table public.frequencias enable row level security;
alter table public.diarios enable row level security;
alter table public.diario_fotos enable row level security;
alter table public.diario_foto_pessoas enable row level security;

-- Turmas: coordenação e recepção gerem; educador lê as próprias.
drop policy if exists "le turmas permitidas" on public.turmas;
create policy "le turmas permitidas" on public.turmas
for select to authenticated using ((select public.pode_acessar_turma(id)));
drop policy if exists "gestao cria turmas" on public.turmas;
create policy "gestao cria turmas" on public.turmas
for insert to authenticated with check ((select public.pode_gerir_turmas()));
drop policy if exists "gestao altera turmas" on public.turmas;
create policy "gestao altera turmas" on public.turmas
for update to authenticated
using ((select public.pode_gerir_turmas())) with check ((select public.pode_gerir_turmas()));

drop policy if exists "le educadores das turmas permitidas" on public.turma_educadores;
create policy "le educadores das turmas permitidas" on public.turma_educadores
for select to authenticated using ((select public.pode_acessar_turma(turma_id)));
drop policy if exists "gestao vincula educadores" on public.turma_educadores;
create policy "gestao vincula educadores" on public.turma_educadores
for insert to authenticated with check ((select public.pode_gerir_turmas()));
drop policy if exists "gestao desvincula educadores" on public.turma_educadores;
create policy "gestao desvincula educadores" on public.turma_educadores
for delete to authenticated using ((select public.pode_gerir_turmas()));

drop policy if exists "le participantes das turmas permitidas" on public.turma_participantes;
create policy "le participantes das turmas permitidas" on public.turma_participantes
for select to authenticated using ((select public.pode_acessar_turma(turma_id)));
drop policy if exists "gestao inclui participantes" on public.turma_participantes;
create policy "gestao inclui participantes" on public.turma_participantes
for insert to authenticated with check ((select public.pode_gerir_turmas()));
drop policy if exists "gestao encerra participacao" on public.turma_participantes;
create policy "gestao encerra participacao" on public.turma_participantes
for update to authenticated
using ((select public.pode_gerir_turmas())) with check ((select public.pode_gerir_turmas()));

-- Encontros, frequência e diário: educador da turma, coordenação e recepção.
drop policy if exists "le encontros permitidos" on public.encontros;
create policy "le encontros permitidos" on public.encontros
for select to authenticated using ((select public.pode_acessar_turma(turma_id)));
drop policy if exists "abre encontros permitidos" on public.encontros;
create policy "abre encontros permitidos" on public.encontros
for insert to authenticated with check ((select public.pode_acessar_turma(turma_id)));
drop policy if exists "altera encontros permitidos" on public.encontros;
create policy "altera encontros permitidos" on public.encontros
for update to authenticated
using ((select public.pode_acessar_turma(turma_id))) with check ((select public.pode_acessar_turma(turma_id)));

drop policy if exists "le frequencias permitidas" on public.frequencias;
create policy "le frequencias permitidas" on public.frequencias
for select to authenticated using ((select public.pode_acessar_encontro(encontro_id)));
drop policy if exists "registra frequencias permitidas" on public.frequencias;
create policy "registra frequencias permitidas" on public.frequencias
for insert to authenticated with check ((select public.pode_acessar_encontro(encontro_id)));
drop policy if exists "corrige frequencias permitidas" on public.frequencias;
create policy "corrige frequencias permitidas" on public.frequencias
for update to authenticated
using ((select public.pode_acessar_encontro(encontro_id))) with check ((select public.pode_acessar_encontro(encontro_id)));

drop policy if exists "le diarios permitidos" on public.diarios;
create policy "le diarios permitidos" on public.diarios
for select to authenticated using ((select public.pode_acessar_encontro(encontro_id)));
drop policy if exists "registra diarios permitidos" on public.diarios;
create policy "registra diarios permitidos" on public.diarios
for insert to authenticated with check ((select public.pode_acessar_encontro(encontro_id)));
drop policy if exists "corrige diarios permitidos" on public.diarios;
create policy "corrige diarios permitidos" on public.diarios
for update to authenticated
using ((select public.pode_acessar_encontro(encontro_id))) with check ((select public.pode_acessar_encontro(encontro_id)));

drop policy if exists "le fotos permitidas" on public.diario_fotos;
create policy "le fotos permitidas" on public.diario_fotos
for select to authenticated using ((select public.pode_acessar_encontro(encontro_id)));
drop policy if exists "registra fotos permitidas" on public.diario_fotos;
create policy "registra fotos permitidas" on public.diario_fotos
for insert to authenticated with check ((select public.pode_acessar_encontro(encontro_id)));
drop policy if exists "remove fotos permitidas" on public.diario_fotos;
create policy "remove fotos permitidas" on public.diario_fotos
for delete to authenticated using ((select public.pode_acessar_encontro(encontro_id)));

drop policy if exists "le pessoas das fotos permitidas" on public.diario_foto_pessoas;
create policy "le pessoas das fotos permitidas" on public.diario_foto_pessoas
for select to authenticated using ((select public.pode_acessar_encontro((select public.encontro_da_foto(foto_id)))));
drop policy if exists "registra pessoas das fotos permitidas" on public.diario_foto_pessoas;
create policy "registra pessoas das fotos permitidas" on public.diario_foto_pessoas
for insert to authenticated with check ((select public.pode_acessar_encontro((select public.encontro_da_foto(foto_id)))));

-- Privilégios mínimos (o Supabase concede privilégios amplos por padrão).
revoke all on table
  public.turmas, public.turma_educadores, public.turma_participantes, public.encontros,
  public.frequencias, public.diarios, public.diario_fotos, public.diario_foto_pessoas
from anon, authenticated;

grant select, insert, update on public.turmas to authenticated;
grant select, insert, delete on public.turma_educadores to authenticated;
grant select, insert, update on public.turma_participantes to authenticated;
grant select, insert, update on public.encontros to authenticated;
grant select, insert, update on public.frequencias to authenticated;
grant select, insert, update on public.diarios to authenticated;
grant select, insert, delete on public.diario_fotos to authenticated;
grant select, insert on public.diario_foto_pessoas to authenticated;

-- 6. Operações -------------------------------------------------------------------------------

-- Educadores ativos, para coordenação e recepção escolherem ao montar a turma.
create or replace function public.listar_educadores()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.pode_gerir_turmas()) then
    raise exception 'Somente a coordenação e a recepção veem a lista de educadores.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', p.user_id, 'nome', p.nome) order by p.nome)
    from public.perfis_acesso p where p.papel = 'educador' and p.ativo
  ), '[]'::jsonb);
end;
$$;

-- Turmas visíveis ao perfil, com atividade, educadores e total de participantes.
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
    'atividade', a.nome,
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
  from public.turmas t
  join public.catalogo_atividades a on a.id = t.atividade_id;
$$;

create or replace function public.salvar_turma(
  p_id uuid,
  p_atividade uuid,
  p_nome text,
  p_dias smallint[],
  p_inicio time,
  p_fim time,
  p_local text,
  p_data_inicio date,
  p_data_fim date,
  p_status text,
  p_educadores uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_educador uuid;
begin
  if not (select public.pode_gerir_turmas()) then
    raise exception 'Somente a coordenação e a recepção montam turmas.' using errcode = '42501';
  end if;

  if p_id is null then
    insert into public.turmas (atividade_id, nome, dias_semana, hora_inicio, hora_fim, local, data_inicio, data_fim, status)
    values (p_atividade, trim(p_nome), coalesce(p_dias, '{}'), p_inicio, p_fim, nullif(trim(p_local), ''),
            coalesce(p_data_inicio, current_date), p_data_fim, coalesce(p_status, 'ativa'))
    returning id into v_id;
  else
    update public.turmas set
      atividade_id = p_atividade, nome = trim(p_nome), dias_semana = coalesce(p_dias, '{}'),
      hora_inicio = p_inicio, hora_fim = p_fim, local = nullif(trim(p_local), ''),
      data_inicio = coalesce(p_data_inicio, data_inicio), data_fim = p_data_fim,
      status = coalesce(p_status, status), atualizado_em = now()
    where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Turma não encontrada.' using errcode = 'P0002';
    end if;
  end if;

  foreach v_educador in array coalesce(p_educadores, '{}'::uuid[]) loop
    if not (select public.usuario_e_educador(v_educador)) then
      raise exception 'Só usuários com perfil de educador podem ser vinculados à turma.' using errcode = '23514';
    end if;
  end loop;

  delete from public.turma_educadores
  where turma_id = v_id and usuario_id <> all (coalesce(p_educadores, '{}'::uuid[]));
  insert into public.turma_educadores (turma_id, usuario_id)
  select v_id, u from unnest(coalesce(p_educadores, '{}'::uuid[])) as u
  on conflict do nothing;

  return v_id;
end;
$$;

-- Inclui e retira participantes mantendo o histórico (data de entrada e de saída).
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

-- Pessoas que escolheram a atividade da turma no cadastro e ainda não participam dela.
create or replace function public.sugerir_participantes(p_turma uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome_completo, 'data_nascimento', p.data_nascimento)
                            order by p.nome_completo), '[]'::jsonb)
  from public.turmas t
  join public.pessoa_atividade_interesse i on i.atividade_id = t.atividade_id
  join public.pessoas_atendidas p on p.id = i.pessoa_atendida_id
  where t.id = p_turma
    and p.status = 'ativo'
    and not exists (
      select 1 from public.turma_participantes tp
      where tp.turma_id = p_turma and tp.pessoa_atendida_id = p.id and tp.data_saida is null
    );
$$;

-- Participantes ativos da turma. O educador recebe só o necessário (nome, nascimento, autorização de imagem).
create or replace function public.participantes_da_turma(p_turma uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.pode_acessar_turma(p_turma)) then
    raise exception 'Você não tem acesso a esta turma.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'pessoa_id', p.id,
      'nome', p.nome_completo,
      'data_nascimento', p.data_nascimento,
      'data_entrada', tp.data_entrada,
      'autoriza_imagem', coalesce((
        select c.autoriza_imagem from public.consentimentos_cadastro c
        where c.pessoa_atendida_id = p.id order by c.criado_em desc limit 1
      ), false)
    ) order by p.nome_completo)
    from public.turma_participantes tp
    join public.pessoas_atendidas p on p.id = tp.pessoa_atendida_id
    where tp.turma_id = p_turma and tp.data_saida is null
  ), '[]'::jsonb);
end;
$$;

-- Abre (ou cria) o encontro da data e devolve a lista de chamada, o diário e as fotos.
create or replace function public.abrir_encontro(p_turma uuid, p_data date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_turma public.turmas%rowtype;
  v_enc public.encontros%rowtype;
begin
  if (select auth.uid()) is null or not (select public.pode_acessar_turma(p_turma)) then
    raise exception 'Você não tem acesso a esta turma.' using errcode = '42501';
  end if;
  select * into v_turma from public.turmas where id = p_turma;
  if not found then
    raise exception 'Turma não encontrada.' using errcode = 'P0002';
  end if;
  if p_data is null or p_data > current_date then
    raise exception 'Não é possível registrar uma data futura.' using errcode = '22007';
  end if;
  if p_data < v_turma.data_inicio then
    raise exception 'A data é anterior ao início da turma.' using errcode = '22007';
  end if;

  select * into v_enc from public.encontros where turma_id = p_turma and data = p_data;
  if not found then
    insert into public.encontros (turma_id, data, criado_por) values (p_turma, p_data, (select auth.uid()))
    returning * into v_enc;
  end if;

  return jsonb_build_object(
    'encontro', jsonb_build_object('id', v_enc.id, 'data', v_enc.data, 'status', v_enc.status, 'motivo_cancelamento', v_enc.motivo_cancelamento),
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'pessoa_id', p.id,
        'nome', p.nome_completo,
        'data_nascimento', p.data_nascimento,
        'autoriza_imagem', coalesce((
          select c.autoriza_imagem from public.consentimentos_cadastro c
          where c.pessoa_atendida_id = p.id order by c.criado_em desc limit 1
        ), false),
        'presente', f.presente,
        'justificativa', f.justificativa
      ) order by p.nome_completo)
      from public.turma_participantes tp
      join public.pessoas_atendidas p on p.id = tp.pessoa_atendida_id
      left join public.frequencias f on f.encontro_id = v_enc.id and f.pessoa_atendida_id = p.id
      where tp.turma_id = p_turma
        and tp.data_entrada <= p_data
        and (tp.data_saida is null or tp.data_saida > p_data)
    ), '[]'::jsonb),
    'diario', (
      select jsonb_build_object('planejamento', d.planejamento, 'relato', d.relato, 'atualizado_em', d.atualizado_em)
      from public.diarios d where d.encontro_id = v_enc.id
    ),
    'fotos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ft.id, 'caminho', ft.storage_path, 'legenda', ft.legenda, 'sem_pessoas', ft.sem_pessoas,
        'pessoas', coalesce((select jsonb_agg(fp.pessoa_atendida_id) from public.diario_foto_pessoas fp where fp.foto_id = ft.id), '[]'::jsonb)
      ) order by ft.criado_em)
      from public.diario_fotos ft where ft.encontro_id = v_enc.id
    ), '[]'::jsonb)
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
  update public.encontros
  set status = p_status, motivo_cancelamento = case when p_status = 'cancelado' then nullif(trim(p_motivo), '') end
  where id = p_encontro;
  if not found then
    raise exception 'Encontro não encontrado ou sem acesso.' using errcode = '42501';
  end if;
end;
$$;

-- Grava a chamada de uma vez; só aceita quem era participante na data do encontro.
create or replace function public.registrar_frequencia(p_encontro uuid, p_itens jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total integer;
begin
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
  return v_total;
end;
$$;

create or replace function public.salvar_diario(p_encontro uuid, p_planejamento text, p_relato text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.diarios (encontro_id, planejamento, relato)
  values (p_encontro, nullif(trim(p_planejamento), ''), nullif(trim(p_relato), ''))
  on conflict (encontro_id) do update set
    planejamento = excluded.planejamento,
    relato = excluded.relato,
    atualizado_por = (select auth.uid()),
    atualizado_em = now();
end;
$$;

-- Registra a foto e as pessoas que aparecem nela; a trava do banco exige autorização de imagem.
create or replace function public.registrar_foto_diario(
  p_encontro uuid,
  p_caminho text,
  p_legenda text,
  p_sem_pessoas boolean,
  p_pessoas uuid[]
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_pessoa uuid;
begin
  if not coalesce(p_sem_pessoas, false) and coalesce(array_length(p_pessoas, 1), 0) = 0 then
    raise exception 'Informe quem aparece na foto ou marque que não há pessoas identificáveis.' using errcode = '23514';
  end if;

  insert into public.diario_fotos (encontro_id, storage_path, legenda, sem_pessoas)
  values (p_encontro, p_caminho, nullif(trim(p_legenda), ''), coalesce(p_sem_pessoas, false))
  returning id into v_id;

  if not coalesce(p_sem_pessoas, false) then
    foreach v_pessoa in array p_pessoas loop
      insert into public.diario_foto_pessoas (foto_id, pessoa_atendida_id) values (v_id, v_pessoa);
    end loop;
  end if;
  return v_id;
end;
$$;

-- Resumo da turma no período: presença por encontro e por participante, diários e fotos.
create or replace function public.relatorio_turma(p_turma uuid, p_de date, p_ate date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_turma public.turmas%rowtype;
  v_de date;
  v_ate date;
begin
  if not (select public.pode_acessar_turma(p_turma)) then
    raise exception 'Você não tem acesso a esta turma.' using errcode = '42501';
  end if;
  select * into v_turma from public.turmas where id = p_turma;
  if not found then
    raise exception 'Turma não encontrada.' using errcode = 'P0002';
  end if;
  v_de := coalesce(p_de, v_turma.data_inicio);
  v_ate := coalesce(p_ate, current_date);

  return jsonb_build_object(
    'turma', jsonb_build_object(
      'nome', v_turma.nome,
      'atividade', (select a.nome from public.catalogo_atividades a where a.id = v_turma.atividade_id),
      'dias_semana', v_turma.dias_semana, 'hora_inicio', v_turma.hora_inicio, 'hora_fim', v_turma.hora_fim, 'local', v_turma.local,
      'educadores', (
        select coalesce(jsonb_agg(public.nome_profissional(te.usuario_id) order by public.nome_profissional(te.usuario_id)), '[]'::jsonb)
        from public.turma_educadores te where te.turma_id = p_turma
      )
    ),
    'periodo', jsonb_build_object('de', v_de, 'ate', v_ate),
    'encontros', coalesce((
      select jsonb_agg(jsonb_build_object(
        'data', e.data,
        'status', e.status,
        'motivo_cancelamento', e.motivo_cancelamento,
        'presentes', (select count(*) from public.frequencias f where f.encontro_id = e.id and f.presente),
        'ausentes', (select count(*) from public.frequencias f where f.encontro_id = e.id and not f.presente),
        'planejamento', d.planejamento,
        'relato', d.relato,
        'fotos', (select count(*) from public.diario_fotos ft where ft.encontro_id = e.id)
      ) order by e.data)
      from public.encontros e
      left join public.diarios d on d.encontro_id = e.id
      where e.turma_id = p_turma and e.data between v_de and v_ate
    ), '[]'::jsonb),
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'nome', x.nome, 'presencas', x.presencas, 'faltas', x.faltas,
        'percentual', case when x.presencas + x.faltas = 0 then null else round(100.0 * x.presencas / (x.presencas + x.faltas)) end
      ) order by x.nome)
      from (
        select p.nome_completo as nome,
               count(*) filter (where f.presente) as presencas,
               count(*) filter (where not f.presente) as faltas
        from public.turma_participantes tp
        join public.pessoas_atendidas p on p.id = tp.pessoa_atendida_id
        left join public.frequencias f on f.pessoa_atendida_id = p.id
          and f.encontro_id in (select e.id from public.encontros e where e.turma_id = p_turma and e.data between v_de and v_ate)
        where tp.turma_id = p_turma
        group by p.id, p.nome_completo
      ) x
    ), '[]'::jsonb)
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'listar_educadores()', 'listar_turmas_detalhadas()',
    'salvar_turma(uuid, uuid, text, smallint[], time, time, text, date, date, text, uuid[])',
    'atualizar_participantes_turma(uuid, uuid[], uuid[], text)', 'sugerir_participantes(uuid)',
    'participantes_da_turma(uuid)', 'abrir_encontro(uuid, date)', 'marcar_encontro(uuid, text, text)',
    'registrar_frequencia(uuid, jsonb)', 'salvar_diario(uuid, text, text)',
    'registrar_foto_diario(uuid, text, text, boolean, uuid[])', 'relatorio_turma(uuid, date, date)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 7. Storage privado para as fotos do diário -------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('atividades-privadas', 'atividades-privadas', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Caminho: diarios/{encontro_id}/{arquivo}. Só quem acessa o encontro lê, envia e remove.
drop policy if exists "le fotos de diario permitidas" on storage.objects;
create policy "le fotos de diario permitidas" on storage.objects
for select to authenticated
using (
  bucket_id = 'atividades-privadas'
  and (storage.foldername(name))[1] = 'diarios'
  and (select public.pode_acessar_encontro_texto((storage.foldername(name))[2]))
);
drop policy if exists "envia fotos de diario permitidas" on storage.objects;
create policy "envia fotos de diario permitidas" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'atividades-privadas'
  and (storage.foldername(name))[1] = 'diarios'
  and (select public.pode_acessar_encontro_texto((storage.foldername(name))[2]))
);
drop policy if exists "remove fotos de diario permitidas" on storage.objects;
create policy "remove fotos de diario permitidas" on storage.objects
for delete to authenticated
using (
  bucket_id = 'atividades-privadas'
  and (storage.foldername(name))[1] = 'diarios'
  and (select public.pode_acessar_encontro_texto((storage.foldername(name))[2]))
);

notify pgrst, 'reload schema';
