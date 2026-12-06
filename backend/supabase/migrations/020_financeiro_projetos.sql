-- Sprint 6: financeiro e projetos (contas, centros de custo, categorias, projetos, lançamentos com rateio,
-- estorno, comprovantes, painel de saldos e alertas, relatórios de prestação de contas e receita do bazar).
-- Aplicar no SQL Editor depois da 019. É segura para repetir.
--
-- Decisões:
--  1. Só a coordenação (admin) e o administrativo acessam o financeiro (pode_gerir_financeiro).
--  2. Nenhuma tabela fin_* recebe insert, update ou delete direto: toda gravação passa por funções.
--  3. Todo lançamento tem rateio. A receita tem um único rateio de 100% para um projeto; a despesa pode ser
--     dividida entre projetos e centros de custo, por percentual ou por valor. Saldo = receitas − despesas rateadas.
--  4. No rateio por percentual, cada parcela é arredondada em centavos e a última recebe a diferença,
--     para que a soma feche exatamente com o total.
--  5. Lançamentos não são alterados nem apagados: a correção é feita por estorno (lançamento inverso, com motivo).
--  6. Projeto: ativo → encerrado → arquivado (e de volta, um passo por vez), sempre com motivo e histórico.
--     Projeto encerrado ou arquivado não recebe lançamentos nem estornos.
--  7. Alerta no painel: projeto ativo que termina em até 60 dias com saldo, e vigência encerrada com saldo.
--  8. Receita do bazar: as vendas com valor registradas no estoque são lançadas em lote; cada venda só pode ser
--     lançada uma vez (vínculo com índice único parcial). O estorno libera as vendas para novo lançamento.
--  9. Comprovantes em bucket privado (PDF, JPEG ou PNG até 5 MB). Um comprovante registrado não pode ser apagado.
-- 10. Trilha de auditoria genérica (tabela auditoria + gatilho), usada aqui nos cadastros do financeiro e
--     reaproveitada nas próximas sprints.
-- As categorias e os centros de custo criados aqui são DADOS DE TESTE / ponto de partida; o Instituto ajusta pela tela.
-- Projetos e contas não são criados: o primeiro cadastro do Instituto é o projeto "Recursos próprios".

-- 1. Funções de apoio e permissão --------------------------------------------------------------------
-- Valor em reais no padrão brasileiro (com locale C, to_char produz 1,234.56; a troca deixa 1.234,56).
create or replace function public.formatar_reais(numeric)
returns text language sql immutable set search_path = ''
as $$ select 'R$ ' || translate(to_char(coalesce($1, 0), 'FM999G999G999G990D00'), ',.', '.,'); $$;

create or replace function public.pode_gerir_financeiro()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select public.papel_atual()) in ('admin', 'administrativo'), false); $$;

revoke all on function public.formatar_reais(numeric) from public;
revoke all on function public.pode_gerir_financeiro() from public;
grant execute on function public.formatar_reais(numeric) to authenticated;
grant execute on function public.pode_gerir_financeiro() to authenticated;

-- 2. Trilha de auditoria genérica ----------------------------------------------------------------------
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  tabela text not null,
  registro_id uuid not null,
  acao text not null check (acao in ('insert', 'update')),
  antes jsonb,
  depois jsonb,
  usuario_id uuid default auth.uid(),
  em timestamptz not null default now()
);
create index if not exists auditoria_registro_idx on public.auditoria (tabela, registro_id, em desc);
create index if not exists auditoria_em_idx on public.auditoria (em desc);
alter table public.auditoria enable row level security;
-- Sem nenhum grant: a trilha só é lida pelas funções de consulta.
revoke all on public.auditoria from anon, authenticated;

create or replace function public.registrar_auditoria()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.auditoria (tabela, registro_id, acao, antes, depois)
    values (tg_table_name, (to_jsonb(new) ->> 'id')::uuid, 'insert', null, to_jsonb(new));
  elsif to_jsonb(old) is distinct from to_jsonb(new) then
    insert into public.auditoria (tabela, registro_id, acao, antes, depois)
    values (tg_table_name, (to_jsonb(new) ->> 'id')::uuid, 'update', to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end;
$$;
revoke all on function public.registrar_auditoria() from public;

-- Quem pode ler o histórico de cada tabela. Recriada nas próximas migrations (parceiros, patrimônio, perfis).
create or replace function public.pode_ver_auditoria(p_tabela text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when left(coalesce(p_tabela, ''), 4) = 'fin_' then (select public.pode_gerir_financeiro())
    else false
  end, false);
$$;
revoke all on function public.pode_ver_auditoria(text) from public;
grant execute on function public.pode_ver_auditoria(text) to authenticated;

-- 3. Tabelas do financeiro --------------------------------------------------------------------------------
create table if not exists public.fin_contas (
  id uuid primary key default gen_random_uuid(),
  banco text not null check (length(trim(banco)) between 2 and 80),
  agencia text not null check (length(trim(agencia)) between 1 and 20),
  conta text not null check (length(trim(conta)) between 1 and 30),
  descricao text not null check (length(trim(descricao)) between 2 and 120),
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists fin_contas_unica_idx on public.fin_contas (lower(trim(banco)), trim(agencia), trim(conta));

create table if not exists public.fin_centros_custo (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  descricao text,
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists fin_centros_custo_nome_idx on public.fin_centros_custo (lower(trim(nome)));

create table if not exists public.fin_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  tipo text not null check (tipo in ('receita', 'despesa')),
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists fin_categorias_nome_idx on public.fin_categorias (tipo, lower(trim(nome)));

create table if not exists public.fin_projetos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 150),
  finalidade text,
  financiador text,
  conta_id uuid references public.fin_contas (id) on delete restrict,
  valor_previsto numeric(14,2) not null default 0 check (valor_previsto >= 0),
  inicio date not null,
  fim date not null,
  situacao text not null default 'ativo' check (situacao in ('ativo', 'encerrado', 'arquivado')),
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz,
  check (fim >= inicio)
);
create unique index if not exists fin_projetos_nome_idx on public.fin_projetos (lower(trim(nome)));
create index if not exists fin_projetos_situacao_idx on public.fin_projetos (situacao);
create index if not exists fin_projetos_fim_idx on public.fin_projetos (fim);

-- Histórico imutável das mudanças de situação do projeto.
create table if not exists public.fin_projeto_situacoes (
  id uuid primary key default gen_random_uuid(),
  projeto_id uuid not null references public.fin_projetos (id) on delete restrict,
  de text not null,
  para text not null,
  motivo text not null check (length(trim(motivo)) > 0),
  por uuid default auth.uid() references auth.users (id),
  em timestamptz not null default now()
);
create index if not exists fin_projeto_situacoes_projeto_idx on public.fin_projeto_situacoes (projeto_id, em desc);

create table if not exists public.fin_lancamentos (
  id uuid primary key default gen_random_uuid(),
  numero bigint generated always as identity unique,
  tipo text not null check (tipo in ('receita', 'despesa')),
  data date not null,
  descricao text not null check (length(trim(descricao)) between 2 and 200),
  valor numeric(14,2) not null check (valor <> 0),
  categoria_id uuid not null references public.fin_categorias (id) on delete restrict,
  conta_id uuid references public.fin_contas (id) on delete restrict,
  documento text,
  observacao text,
  origem text not null default 'manual' check (origem in ('manual', 'bazar', 'estorno')),
  estorno_de uuid references public.fin_lancamentos (id) on delete restrict,
  motivo_estorno text,
  registrado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  check (
    (estorno_de is null and valor > 0 and origem <> 'estorno')
    or (estorno_de is not null and valor < 0 and origem = 'estorno' and nullif(trim(motivo_estorno), '') is not null)
  )
);
-- Um único estorno por lançamento.
create unique index if not exists fin_lancamentos_estorno_idx on public.fin_lancamentos (estorno_de) where estorno_de is not null;
create index if not exists fin_lancamentos_data_idx on public.fin_lancamentos (data desc);
create index if not exists fin_lancamentos_categoria_idx on public.fin_lancamentos (categoria_id);
create index if not exists fin_lancamentos_conta_idx on public.fin_lancamentos (conta_id);

create table if not exists public.fin_rateios (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.fin_lancamentos (id) on delete restrict,
  projeto_id uuid not null references public.fin_projetos (id) on delete restrict,
  centro_custo_id uuid references public.fin_centros_custo (id) on delete restrict,
  percentual numeric(7,4) check (percentual is null or (percentual > 0 and percentual <= 100)),
  valor numeric(14,2) not null check (valor <> 0)
);
create index if not exists fin_rateios_lancamento_idx on public.fin_rateios (lancamento_id);
create index if not exists fin_rateios_projeto_idx on public.fin_rateios (projeto_id);
create index if not exists fin_rateios_centro_idx on public.fin_rateios (centro_custo_id);

create table if not exists public.fin_comprovantes (
  id uuid primary key default gen_random_uuid(),
  lancamento_id uuid not null references public.fin_lancamentos (id) on delete restrict,
  storage_path text not null unique,
  nome_arquivo text,
  enviado_por uuid default auth.uid() references auth.users (id),
  enviado_em timestamptz not null default now()
);
create index if not exists fin_comprovantes_lancamento_idx on public.fin_comprovantes (lancamento_id);

create table if not exists public.fin_bazar_vinculos (
  id uuid primary key default gen_random_uuid(),
  movimento_id uuid not null references public.estoque_movimentos (id) on delete restrict,
  lancamento_id uuid not null references public.fin_lancamentos (id) on delete restrict,
  estornado boolean not null default false,
  criado_em timestamptz not null default now()
);
-- Impede lançar duas vezes a mesma venda (enquanto o lançamento não for estornado).
create unique index if not exists fin_bazar_vinculos_movimento_idx on public.fin_bazar_vinculos (movimento_id) where not estornado;
create index if not exists fin_bazar_vinculos_lancamento_idx on public.fin_bazar_vinculos (lancamento_id);

-- 4. Dados iniciais (de teste; o Instituto ajusta pela tela) --------------------------------------------------
insert into public.fin_categorias (nome, tipo) values
  ('Repasse de termo/convênio', 'receita'), ('Doação em dinheiro', 'receita'), ('Bazar', 'receita'),
  ('Saldo anterior', 'receita'), ('Rendimento de aplicação', 'receita'), ('Outras receitas', 'receita'),
  ('Recursos humanos', 'despesa'), ('Material de consumo', 'despesa'), ('Alimentação', 'despesa'),
  ('Serviços de terceiros', 'despesa'), ('Tarifas bancárias', 'despesa'), ('Equipamentos', 'despesa'), ('Outras despesas', 'despesa')
on conflict do nothing;
insert into public.fin_centros_custo (nome) values ('Administrativo'), ('Pedagógico'), ('Social')
on conflict do nothing;

-- 5. Auditoria dos cadastros do financeiro ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['fin_contas', 'fin_centros_custo', 'fin_categorias', 'fin_projetos'] loop
    execute format('drop trigger if exists auditoria_%s on public.%I', t, t);
    execute format('create trigger auditoria_%s after insert or update on public.%I for each row execute function public.registrar_auditoria()', t, t);
  end loop;
end $$;

-- 6. Regras de acesso: só leitura para o financeiro; nenhuma escrita direta -------------------------------------
do $$
declare t text;
begin
  foreach t in array array['fin_contas', 'fin_centros_custo', 'fin_categorias', 'fin_projetos', 'fin_projeto_situacoes',
                           'fin_lancamentos', 'fin_rateios', 'fin_comprovantes', 'fin_bazar_vinculos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "financeiro leitura" on public.%I', t);
    execute format('create policy "financeiro leitura" on public.%I for select to authenticated using ((select public.pode_gerir_financeiro()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- 7. Cadastros: contas, centros de custo, categorias e projetos -----------------------------------------------
create or replace function public.salvar_fin_conta(p_id uuid, p_banco text, p_agencia text, p_conta text, p_descricao text, p_ativo boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_banco text := trim(coalesce(p_banco, ''));
  v_agencia text := trim(coalesce(p_agencia, ''));
  v_conta text := trim(coalesce(p_conta, ''));
  v_descricao text := trim(coalesce(p_descricao, ''));
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if length(v_banco) < 2 then raise exception 'Informe o banco.' using errcode = '23514'; end if;
  if length(v_banco) > 80 then raise exception 'O nome do banco pode ter até 80 caracteres.' using errcode = '23514'; end if;
  if length(v_agencia) < 1 then raise exception 'Informe a agência.' using errcode = '23514'; end if;
  if length(v_agencia) > 20 then raise exception 'A agência pode ter até 20 caracteres.' using errcode = '23514'; end if;
  if length(v_conta) < 1 then raise exception 'Informe a conta.' using errcode = '23514'; end if;
  if length(v_conta) > 30 then raise exception 'A conta pode ter até 30 caracteres.' using errcode = '23514'; end if;
  if length(v_descricao) < 2 then raise exception 'Informe a descrição da conta.' using errcode = '23514'; end if;
  if length(v_descricao) > 120 then raise exception 'A descrição da conta pode ter até 120 caracteres.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.fin_contas (banco, agencia, conta, descricao, ativo)
    values (v_banco, v_agencia, v_conta, v_descricao, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.fin_contas set banco = v_banco, agencia = v_agencia, conta = v_conta, descricao = v_descricao,
      ativo = coalesce(p_ativo, ativo), atualizado_por = auth.uid(), atualizado_em = now()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Conta não encontrada.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe esta conta cadastrada.' using errcode = '23505';
end;
$$;

create or replace function public.salvar_fin_centro_custo(p_id uuid, p_nome text, p_descricao text, p_ativo boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do centro de custo.' using errcode = '23514'; end if;
  if length(v_nome) > 80 then raise exception 'O nome do centro de custo pode ter até 80 caracteres.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.fin_centros_custo (nome, descricao, ativo)
    values (v_nome, nullif(trim(p_descricao), ''), coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.fin_centros_custo set nome = v_nome, descricao = nullif(trim(p_descricao), ''), ativo = coalesce(p_ativo, ativo),
      atualizado_por = auth.uid(), atualizado_em = now()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Centro de custo não encontrado.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe um centro de custo com este nome.' using errcode = '23505';
end;
$$;

create or replace function public.salvar_fin_categoria(p_id uuid, p_nome text, p_tipo text, p_ativo boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, '')); v_tipo_atual text;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome da categoria.' using errcode = '23514'; end if;
  if length(v_nome) > 80 then raise exception 'O nome da categoria pode ter até 80 caracteres.' using errcode = '23514'; end if;
  if p_tipo is null or p_tipo not in ('receita', 'despesa') then raise exception 'Tipo de categoria inválido.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.fin_categorias (nome, tipo, ativo) values (v_nome, p_tipo, coalesce(p_ativo, true)) returning id into v_id;
  else
    select tipo into v_tipo_atual from public.fin_categorias where id = p_id for update;
    if v_tipo_atual is null then raise exception 'Categoria não encontrada.' using errcode = 'P0002'; end if;
    if v_tipo_atual <> p_tipo and exists (select 1 from public.fin_lancamentos where categoria_id = p_id) then
      raise exception 'Esta categoria já tem lançamentos; o tipo não pode mudar.' using errcode = '23514';
    end if;
    update public.fin_categorias set nome = v_nome, tipo = p_tipo, ativo = coalesce(p_ativo, ativo),
      atualizado_por = auth.uid(), atualizado_em = now()
    where id = p_id returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe uma categoria com este nome.' using errcode = '23505';
end;
$$;

-- p_dados: {id, nome, finalidade, financiador, conta_id, valor_previsto, inicio, fim}
create or replace function public.salvar_fin_projeto(p_dados jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid := nullif(p_dados ->> 'id', '')::uuid;
  v_nome text := trim(coalesce(p_dados ->> 'nome', ''));
  v_conta uuid := nullif(p_dados ->> 'conta_id', '')::uuid;
  v_previsto numeric := coalesce(nullif(p_dados ->> 'valor_previsto', '')::numeric, 0);
  v_inicio date := nullif(p_dados ->> 'inicio', '')::date;
  v_fim date := nullif(p_dados ->> 'fim', '')::date;
  v_situacao text;
  v_conta_atual uuid;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if v_id is not null then
    select situacao, conta_id into v_situacao, v_conta_atual from public.fin_projetos where id = v_id for update;
    if v_situacao is null then raise exception 'Projeto não encontrado.' using errcode = 'P0002'; end if;
    if v_situacao <> 'ativo' then raise exception 'Reabra o projeto para editar.' using errcode = '23514'; end if;
  end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do projeto.' using errcode = '23514'; end if;
  if length(v_nome) > 150 then raise exception 'O nome do projeto pode ter até 150 caracteres.' using errcode = '23514'; end if;
  if v_inicio is null or v_fim is null then raise exception 'Informe o início e o fim da vigência.' using errcode = '23514'; end if;
  if v_fim < v_inicio then raise exception 'O fim da vigência não pode ser antes do início.' using errcode = '23514'; end if;
  if v_previsto < 0 then raise exception 'O valor previsto não pode ser negativo.' using errcode = '23514'; end if;
  -- Uma conta desativada depois do cadastro não impede editar o projeto; só não pode ser escolhida de novo.
  if v_conta is not null and v_conta is distinct from v_conta_atual
     and not exists (select 1 from public.fin_contas where id = v_conta and ativo) then
    raise exception 'Conta bancária não encontrada ou desativada.' using errcode = '23514';
  end if;

  if v_id is null then
    insert into public.fin_projetos (nome, finalidade, financiador, conta_id, valor_previsto, inicio, fim)
    values (v_nome, nullif(trim(p_dados ->> 'finalidade'), ''), nullif(trim(p_dados ->> 'financiador'), ''), v_conta,
            round(v_previsto, 2), v_inicio, v_fim)
    returning id into v_id;
  else
    update public.fin_projetos set nome = v_nome, finalidade = nullif(trim(p_dados ->> 'finalidade'), ''),
      financiador = nullif(trim(p_dados ->> 'financiador'), ''), conta_id = v_conta, valor_previsto = round(v_previsto, 2),
      inicio = v_inicio, fim = v_fim, atualizado_por = auth.uid(), atualizado_em = now()
    where id = v_id;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe um projeto com este nome.' using errcode = '23505';
end;
$$;

-- 8. Situação do projeto (encerrar, reabrir, arquivar, desarquivar) --------------------------------------------
create or replace function public.alterar_situacao_fin_projeto(p_projeto uuid, p_situacao text, p_motivo text)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_atual text;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Informe o motivo.' using errcode = '23514'; end if;
  select situacao into v_atual from public.fin_projetos where id = p_projeto for update;
  if v_atual is null then raise exception 'Projeto não encontrado.' using errcode = 'P0002'; end if;
  if v_atual = 'ativo' and p_situacao = 'arquivado' then raise exception 'Encerre o projeto antes de arquivar.' using errcode = '23514'; end if;
  if not ((v_atual = 'ativo' and p_situacao = 'encerrado') or (v_atual = 'encerrado' and p_situacao = 'ativo')
       or (v_atual = 'encerrado' and p_situacao = 'arquivado') or (v_atual = 'arquivado' and p_situacao = 'encerrado')) then
    raise exception 'Mudança de situação não permitida.' using errcode = '23514';
  end if;
  update public.fin_projetos set situacao = p_situacao, atualizado_por = auth.uid(), atualizado_em = now() where id = p_projeto;
  insert into public.fin_projeto_situacoes (projeto_id, de, para, motivo) values (p_projeto, v_atual, p_situacao, trim(p_motivo));
end;
$$;

-- 9. Lançamento com rateio -------------------------------------------------------------------------------------
-- p_lancamento: {tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, modo ('percentual'|'valor')}
-- p_rateios: [{projeto_id, centro_custo_id, percentual}] ou [{projeto_id, centro_custo_id, valor}]
create or replace function public.registrar_fin_lancamento(p_lancamento jsonb, p_rateios jsonb)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_tipo text := p_lancamento ->> 'tipo';
  v_data date := nullif(p_lancamento ->> 'data', '')::date;
  v_descricao text := trim(coalesce(p_lancamento ->> 'descricao', ''));
  v_valor numeric := round(nullif(p_lancamento ->> 'valor', '')::numeric, 2);
  v_categoria uuid := nullif(p_lancamento ->> 'categoria_id', '')::uuid;
  v_conta uuid := nullif(p_lancamento ->> 'conta_id', '')::uuid;
  v_modo text := coalesce(nullif(p_lancamento ->> 'modo', ''), 'percentual');
  v_itens jsonb := case when jsonb_typeof(p_rateios) = 'array' then p_rateios else '[]'::jsonb end;
  v_n integer;
  v_item jsonb;
  v_ordem bigint;
  v_projeto uuid;
  v_centro uuid;
  v_nome text;
  v_situacao text;
  v_soma numeric := 0;
  v_acumulado numeric := 0;
  v_parcela numeric;
  v_pct numeric;
  v_id uuid;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if v_tipo is null or v_tipo not in ('receita', 'despesa') then raise exception 'Tipo de lançamento inválido.' using errcode = '23514'; end if;
  if v_data is null then raise exception 'Informe a data.' using errcode = '23514'; end if;
  if v_data > current_date then raise exception 'A data do lançamento não pode ser futura.' using errcode = '23514'; end if;
  if length(v_descricao) < 2 then raise exception 'Informe a descrição.' using errcode = '23514'; end if;
  if length(v_descricao) > 200 then raise exception 'A descrição pode ter até 200 caracteres.' using errcode = '23514'; end if;
  if v_valor is null or v_valor <= 0 then raise exception 'Informe um valor maior que zero.' using errcode = '23514'; end if;
  if v_categoria is null or not exists (select 1 from public.fin_categorias where id = v_categoria and ativo and tipo = v_tipo) then
    raise exception '%', case when v_tipo = 'receita' then 'Escolha uma categoria de receita.' else 'Escolha uma categoria de despesa.' end using errcode = '23514';
  end if;
  if v_conta is not null and not exists (select 1 from public.fin_contas where id = v_conta and ativo) then
    raise exception 'Conta bancária não encontrada ou desativada.' using errcode = '23514';
  end if;

  v_n := jsonb_array_length(v_itens);
  if v_n = 0 then
    raise exception '%', case when v_tipo = 'receita' then 'Informe o projeto.' else 'Distribua a despesa entre ao menos um projeto.' end using errcode = '23514';
  end if;
  if v_tipo = 'receita' and v_n > 1 then raise exception 'A receita vai para um único projeto.' using errcode = '23514'; end if;

  for v_item in select e from jsonb_array_elements(v_itens) as t(e) loop
    v_projeto := nullif(v_item ->> 'projeto_id', '')::uuid;
    v_nome := null; v_situacao := null;
    select nome, situacao into v_nome, v_situacao from public.fin_projetos where id = v_projeto for share;
    if v_nome is null then raise exception 'Projeto não encontrado.' using errcode = 'P0002'; end if;
    if v_situacao <> 'ativo' then
      raise exception '%', format('O projeto "%s" está encerrado ou arquivado e não recebe lançamentos.', v_nome) using errcode = '23514';
    end if;
    v_centro := nullif(v_item ->> 'centro_custo_id', '')::uuid;
    if v_tipo = 'despesa' and v_centro is null then raise exception 'Informe o centro de custo de cada parcela.' using errcode = '23514'; end if;
    if v_centro is not null and not exists (select 1 from public.fin_centros_custo where id = v_centro and ativo) then
      raise exception 'Centro de custo não encontrado ou desativado.' using errcode = '23514';
    end if;
  end loop;

  select p.nome into v_nome
  from (select nullif(e ->> 'projeto_id', '')::uuid as projeto, nullif(e ->> 'centro_custo_id', '')::uuid as centro from jsonb_array_elements(v_itens) as t(e)) x
  join public.fin_projetos p on p.id = x.projeto
  group by p.nome, x.projeto, x.centro
  having count(*) > 1
  limit 1;
  if found then
    raise exception '%', format('O projeto "%s" aparece repetido no rateio com o mesmo centro de custo.', v_nome) using errcode = '23514';
  end if;

  if v_tipo = 'despesa' then
    if v_modo = 'percentual' then
      for v_item in select e from jsonb_array_elements(v_itens) as t(e) loop
        v_pct := round(nullif(v_item ->> 'percentual', '')::numeric, 4);
        if v_pct is null or v_pct <= 0 or v_pct > 100 then raise exception 'Cada percentual deve ser maior que zero e no máximo 100.' using errcode = '23514'; end if;
        v_soma := v_soma + v_pct;
      end loop;
      if v_soma <> 100 then
        raise exception '%', format('Os percentuais somam %s%%; devem somar 100%%.',
          replace(rtrim(rtrim(to_char(v_soma, 'FM99990.0000'), '0'), '.'), '.', ',')) using errcode = '23514';
      end if;
    elsif v_modo = 'valor' then
      for v_item in select e from jsonb_array_elements(v_itens) as t(e) loop
        v_parcela := round(nullif(v_item ->> 'valor', '')::numeric, 2);
        if v_parcela is null or v_parcela <= 0 then raise exception 'Cada parcela deve ser maior que zero.' using errcode = '23514'; end if;
        v_soma := v_soma + v_parcela;
      end loop;
      if v_soma <> v_valor then
        raise exception '%', format('As parcelas somam %s; devem somar o valor total de %s.', public.formatar_reais(v_soma), public.formatar_reais(v_valor)) using errcode = '23514';
      end if;
    else
      raise exception 'Modo de rateio inválido.' using errcode = '23514';
    end if;
  end if;

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, origem)
  values (v_tipo, v_data, v_descricao, v_valor, v_categoria, v_conta,
          nullif(trim(p_lancamento ->> 'documento'), ''), nullif(trim(p_lancamento ->> 'observacao'), ''), 'manual')
  returning id into v_id;

  if v_tipo = 'receita' then
    insert into public.fin_rateios (lancamento_id, projeto_id, centro_custo_id, percentual, valor)
    select v_id, nullif(e ->> 'projeto_id', '')::uuid, nullif(e ->> 'centro_custo_id', '')::uuid, 100, v_valor
    from jsonb_array_elements(v_itens) as t(e);
  elsif v_modo = 'percentual' then
    -- Todas as parcelas arredondadas em centavos, menos a última, que recebe a diferença.
    for v_item, v_ordem in select e, o from jsonb_array_elements(v_itens) with ordinality as t(e, o) loop
      v_pct := round((v_item ->> 'percentual')::numeric, 4);
      if v_ordem < v_n then v_parcela := round(v_valor * v_pct / 100, 2); else v_parcela := v_valor - v_acumulado; end if;
      if v_parcela <= 0 then raise exception 'O valor é pequeno demais para ser dividido nestes percentuais.' using errcode = '23514'; end if;
      v_acumulado := v_acumulado + v_parcela;
      insert into public.fin_rateios (lancamento_id, projeto_id, centro_custo_id, percentual, valor)
      values (v_id, (v_item ->> 'projeto_id')::uuid, nullif(v_item ->> 'centro_custo_id', '')::uuid, v_pct, v_parcela);
    end loop;
  else
    insert into public.fin_rateios (lancamento_id, projeto_id, centro_custo_id, percentual, valor)
    select v_id, (e ->> 'projeto_id')::uuid, nullif(e ->> 'centro_custo_id', '')::uuid, null, round((e ->> 'valor')::numeric, 2)
    from jsonb_array_elements(v_itens) as t(e);
  end if;
  return v_id;
end;
$$;

-- 10. Estorno: lançamento inverso com motivo; o original é mantido -------------------------------------------
create or replace function public.estornar_fin_lancamento(p_lancamento uuid, p_motivo text)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_original public.fin_lancamentos%rowtype; v_nome text; v_id uuid;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if nullif(trim(coalesce(p_motivo, '')), '') is null then raise exception 'Informe o motivo do estorno.' using errcode = '23514'; end if;
  select * into v_original from public.fin_lancamentos where id = p_lancamento for update;
  if not found then raise exception 'Lançamento não encontrado.' using errcode = 'P0002'; end if;
  if v_original.estorno_de is not null then raise exception 'Um estorno não pode ser estornado.' using errcode = '23514'; end if;
  if exists (select 1 from public.fin_lancamentos where estorno_de = p_lancamento) then
    raise exception 'Este lançamento já foi estornado.' using errcode = '23505';
  end if;
  select p.nome into v_nome
  from public.fin_rateios r join public.fin_projetos p on p.id = r.projeto_id
  where r.lancamento_id = p_lancamento and p.situacao <> 'ativo'
  order by p.nome limit 1;
  if v_nome is not null then raise exception '%', format('Reabra o projeto "%s" para estornar.', v_nome) using errcode = '23514'; end if;

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, origem, estorno_de, motivo_estorno)
  values (v_original.tipo, current_date, left('Estorno: ' || v_original.descricao, 200), -v_original.valor, v_original.categoria_id,
          v_original.conta_id, v_original.documento, null, 'estorno', v_original.id, trim(p_motivo))
  returning id into v_id;
  insert into public.fin_rateios (lancamento_id, projeto_id, centro_custo_id, percentual, valor)
  select v_id, r.projeto_id, r.centro_custo_id, r.percentual, -r.valor from public.fin_rateios r where r.lancamento_id = p_lancamento;

  -- As vendas do bazar voltam a ficar disponíveis para lançar.
  if v_original.origem = 'bazar' then
    update public.fin_bazar_vinculos set estornado = true where lancamento_id = p_lancamento;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Este lançamento já foi estornado.' using errcode = '23505';
end;
$$;

-- 11. Comprovantes ------------------------------------------------------------------------------------------------
create or replace function public.registrar_fin_comprovante(p_lancamento uuid, p_caminho text, p_nome text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  if p_lancamento is null or p_caminho is null or position('..' in p_caminho) > 0
     or left(p_caminho, length('lancamentos/' || p_lancamento::text || '/')) <> 'lancamentos/' || p_lancamento::text || '/' then
    raise exception 'Caminho de arquivo inválido.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.fin_lancamentos where id = p_lancamento) then raise exception 'Lançamento não encontrado.' using errcode = 'P0002'; end if;
  insert into public.fin_comprovantes (lancamento_id, storage_path, nome_arquivo)
  values (p_lancamento, p_caminho, nullif(left(trim(coalesce(p_nome, '')), 200), ''))
  returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'Este arquivo já foi registrado.' using errcode = '23505';
end;
$$;

-- Usada na política de remoção do Storage: um comprovante registrado não pode ser apagado.
create or replace function public.comprovante_fin_registrado(p_caminho text)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.fin_comprovantes where storage_path = p_caminho); $$;

-- 12. Consultas ------------------------------------------------------------------------------------------------
-- Painel: saldo, percentuais e alertas de cada projeto, mais os totais.
create or replace function public.fin_painel()
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_hoje date := current_date;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa o financeiro.' using errcode = '42501'; end if;
  return (
    with totais as (
      select r.projeto_id,
             coalesce(sum(r.valor) filter (where l.tipo = 'receita'), 0) as receitas,
             coalesce(sum(r.valor) filter (where l.tipo = 'despesa'), 0) as despesas
      from public.fin_rateios r join public.fin_lancamentos l on l.id = r.lancamento_id
      group by r.projeto_id
    ), base as (
      select p.id, p.nome, p.financiador, p.conta_id, p.valor_previsto, p.inicio, p.fim, p.situacao,
             case when c.id is null then null else c.descricao || ' (' || c.banco || ' · ag. ' || c.agencia || ' · c/c ' || c.conta || ')' end as conta,
             coalesce(t.receitas, 0) as receitas, coalesce(t.despesas, 0) as despesas,
             coalesce(t.receitas, 0) - coalesce(t.despesas, 0) as saldo
      from public.fin_projetos p
      left join public.fin_contas c on c.id = p.conta_id
      left join totais t on t.projeto_id = p.id
    )
    select jsonb_build_object(
      'hoje', v_hoje,
      'projetos', coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'nome', b.nome, 'financiador', b.financiador, 'conta_id', b.conta_id, 'conta', b.conta,
        'valor_previsto', b.valor_previsto, 'inicio', b.inicio, 'fim', b.fim, 'situacao', b.situacao,
        'receitas', b.receitas, 'despesas', b.despesas, 'saldo', b.saldo,
        'executado_pct', case when b.valor_previsto > 0 then round(b.despesas / b.valor_previsto * 100, 1) end,
        'recebido_pct', case when b.valor_previsto > 0 then round(b.receitas / b.valor_previsto * 100, 1) end,
        'dias_para_fim', b.fim - v_hoje,
        'alerta', case
          when b.situacao = 'ativo' and b.fim between v_hoje and v_hoje + 60 and b.saldo > 0 then 'termina_em_breve'
          when b.situacao in ('ativo', 'encerrado') and b.fim < v_hoje and b.saldo > 0 then 'vencido_com_saldo'
        end
      ) order by b.nome), '[]'::jsonb),
      'totais', jsonb_build_object(
        'receitas', coalesce(sum(b.receitas), 0),
        'despesas', coalesce(sum(b.despesas), 0),
        'saldo', coalesce(sum(b.saldo), 0),
        'saldo_ativos', coalesce(sum(b.saldo) filter (where b.situacao = 'ativo'), 0),
        'projetos_ativos', count(*) filter (where b.situacao = 'ativo')
      )
    )
    from base b
  );
end;
$$;

-- Lista de lançamentos. p_filtros: {de, ate, tipo, projeto_id, centro_custo_id, categoria_id, conta_id, busca, incluir_estornos}
-- Com incluir_estornos = false, somem os estornos e os lançamentos estornados (os pares que se anulam).
create or replace function public.fin_lancamentos_lista(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_f jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_de date := nullif(v_f ->> 'de', '')::date;
  v_ate date := nullif(v_f ->> 'ate', '')::date;
  v_tipo text := nullif(v_f ->> 'tipo', '');
  v_projeto uuid := nullif(v_f ->> 'projeto_id', '')::uuid;
  v_centro uuid := nullif(v_f ->> 'centro_custo_id', '')::uuid;
  v_categoria uuid := nullif(v_f ->> 'categoria_id', '')::uuid;
  v_conta uuid := nullif(v_f ->> 'conta_id', '')::uuid;
  v_busca text := lower(nullif(trim(coalesce(v_f ->> 'busca', '')), ''));
  v_estornos boolean := coalesce(nullif(v_f ->> 'incluir_estornos', '')::boolean, true);
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa o financeiro.' using errcode = '42501'; end if;
  return (
    with filtrados as (
      select l.* from public.fin_lancamentos l
      where (v_de is null or l.data >= v_de)
        and (v_ate is null or l.data <= v_ate)
        and (v_tipo is null or l.tipo = v_tipo)
        and (v_categoria is null or l.categoria_id = v_categoria)
        and (v_conta is null or l.conta_id = v_conta)
        and (v_busca is null or position(v_busca in lower(l.descricao)) > 0 or position(v_busca in lower(coalesce(l.documento, ''))) > 0 or l.numero::text = v_busca)
        and ((v_projeto is null and v_centro is null) or exists (
          select 1 from public.fin_rateios r where r.lancamento_id = l.id
            and (v_projeto is null or r.projeto_id = v_projeto) and (v_centro is null or r.centro_custo_id = v_centro)))
        and (v_estornos or (l.origem <> 'estorno' and not exists (select 1 from public.fin_lancamentos e where e.estorno_de = l.id)))
    ), pagina as (
      select * from filtrados order by data desc, numero desc limit 2000
    )
    select jsonb_build_object(
      'total', (select count(*) from filtrados),
      'linhas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'numero', l.numero, 'tipo', l.tipo, 'data', l.data, 'descricao', l.descricao, 'valor', l.valor,
        'categoria_id', l.categoria_id, 'categoria', cat.nome, 'conta_id', l.conta_id,
        'conta', case when c.id is null then null else c.descricao || ' (' || c.banco || ' · ag. ' || c.agencia || ' · c/c ' || c.conta || ')' end,
        'documento', l.documento, 'observacao', l.observacao, 'origem', l.origem,
        'estorno_de_numero', o.numero, 'motivo_estorno', l.motivo_estorno,
        'estornado', e.id is not null,
        'estorno', case when e.id is null then null else jsonb_build_object('numero', e.numero, 'data', e.data, 'motivo', e.motivo_estorno) end,
        'registrado_por', public.nome_profissional(l.registrado_por), 'criado_em', l.criado_em,
        'rateios', (select coalesce(jsonb_agg(jsonb_build_object('projeto_id', r.projeto_id, 'projeto', p.nome, 'centro_custo', cc.nome,
                      'percentual', r.percentual, 'valor', r.valor) order by p.nome, cc.nome), '[]'::jsonb)
                    from public.fin_rateios r join public.fin_projetos p on p.id = r.projeto_id
                    left join public.fin_centros_custo cc on cc.id = r.centro_custo_id
                    where r.lancamento_id = l.id),
        'comprovantes', (select coalesce(jsonb_agg(jsonb_build_object('id', fc.id, 'caminho', fc.storage_path, 'nome', fc.nome_arquivo) order by fc.enviado_em), '[]'::jsonb)
                         from public.fin_comprovantes fc where fc.lancamento_id = l.id),
        'valor_no_filtro', (select coalesce(sum(r.valor), 0) from public.fin_rateios r where r.lancamento_id = l.id
                              and (v_projeto is null or r.projeto_id = v_projeto) and (v_centro is null or r.centro_custo_id = v_centro))
      ) order by l.data desc, l.numero desc)
      from pagina l
      join public.fin_categorias cat on cat.id = l.categoria_id
      left join public.fin_contas c on c.id = l.conta_id
      left join public.fin_lancamentos o on o.id = l.estorno_de
      left join public.fin_lancamentos e on e.estorno_de = l.id), '[]'::jsonb)
    )
  );
end;
$$;

-- Relatório de prestação de contas, calculado sobre as parcelas do rateio.
-- p_filtros: {de, ate, projeto_id, centro_custo_id, categoria_id}
create or replace function public.fin_relatorio(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_f jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_de date := nullif(v_f ->> 'de', '')::date;
  v_ate date := nullif(v_f ->> 'ate', '')::date;
  v_projeto uuid := nullif(v_f ->> 'projeto_id', '')::uuid;
  v_centro uuid := nullif(v_f ->> 'centro_custo_id', '')::uuid;
  v_categoria uuid := nullif(v_f ->> 'categoria_id', '')::uuid;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa o financeiro.' using errcode = '42501'; end if;
  return (
    with parcelas as (
      select l.id as lancamento_id, l.data, l.numero, l.tipo, l.descricao, l.documento, l.origem,
             cat.nome as categoria, p.nome as projeto, coalesce(cc.nome, 'Sem centro de custo') as centro, r.valor
      from public.fin_rateios r
      join public.fin_lancamentos l on l.id = r.lancamento_id
      join public.fin_categorias cat on cat.id = l.categoria_id
      join public.fin_projetos p on p.id = r.projeto_id
      left join public.fin_centros_custo cc on cc.id = r.centro_custo_id
      where (v_de is null or l.data >= v_de)
        and (v_ate is null or l.data <= v_ate)
        and (v_projeto is null or r.projeto_id = v_projeto)
        and (v_centro is null or r.centro_custo_id = v_centro)
        and (v_categoria is null or l.categoria_id = v_categoria)
    )
    select jsonb_build_object(
      'por_projeto', (select coalesce(jsonb_agg(x order by x ->> 'projeto'), '[]'::jsonb) from (
        select jsonb_build_object('projeto', projeto,
          'receitas', coalesce(sum(valor) filter (where tipo = 'receita'), 0),
          'despesas', coalesce(sum(valor) filter (where tipo = 'despesa'), 0),
          'saldo_periodo', coalesce(sum(valor) filter (where tipo = 'receita'), 0) - coalesce(sum(valor) filter (where tipo = 'despesa'), 0)) as x
        from parcelas group by projeto) s),
      'por_centro', (select coalesce(jsonb_agg(x order by x ->> 'centro'), '[]'::jsonb) from (
        select jsonb_build_object('centro', centro,
          'despesas', coalesce(sum(valor) filter (where tipo = 'despesa'), 0),
          'receitas', coalesce(sum(valor) filter (where tipo = 'receita'), 0)) as x
        from parcelas group by centro) s),
      'por_categoria', (select coalesce(jsonb_agg(x order by x ->> 'tipo' desc, x ->> 'categoria'), '[]'::jsonb) from (
        select jsonb_build_object('tipo', tipo, 'categoria', categoria, 'total', sum(valor)) as x
        from parcelas group by tipo, categoria) s),
      'por_mes', (select coalesce(jsonb_agg(x order by x ->> 'mes'), '[]'::jsonb) from (
        select jsonb_build_object('mes', to_char(data, 'YYYY-MM'),
          'receitas', coalesce(sum(valor) filter (where tipo = 'receita'), 0),
          'despesas', coalesce(sum(valor) filter (where tipo = 'despesa'), 0)) as x
        from parcelas group by to_char(data, 'YYYY-MM')) s),
      'linhas', (select coalesce(jsonb_agg(jsonb_build_object(
          'data', pa.data, 'numero', pa.numero, 'tipo', pa.tipo, 'descricao', pa.descricao, 'categoria', pa.categoria,
          'projeto', pa.projeto, 'centro', pa.centro, 'valor_parcela', pa.valor, 'documento', pa.documento, 'origem', pa.origem,
          'comprovantes', (select count(*) from public.fin_comprovantes fc where fc.lancamento_id = pa.lancamento_id)
        ) order by pa.data, pa.numero, pa.projeto), '[]'::jsonb) from parcelas pa)
    )
  );
end;
$$;

-- Dados do projeto, histórico de situações, totais por categoria e saldo.
create or replace function public.fin_projeto_detalhe(p_projeto uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_projeto jsonb;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa o financeiro.' using errcode = '42501'; end if;
  select to_jsonb(p) || jsonb_build_object('conta', case when c.id is null then null else c.descricao || ' (' || c.banco || ' · ag. ' || c.agencia || ' · c/c ' || c.conta || ')' end)
  into v_projeto
  from public.fin_projetos p left join public.fin_contas c on c.id = p.conta_id
  where p.id = p_projeto;
  if v_projeto is null then raise exception 'Projeto não encontrado.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'projeto', v_projeto,
    'situacoes', (select coalesce(jsonb_agg(jsonb_build_object('de', s.de, 'para', s.para, 'motivo', s.motivo,
                    'por', public.nome_profissional(s.por), 'em', s.em) order by s.em desc), '[]'::jsonb)
                  from public.fin_projeto_situacoes s where s.projeto_id = p_projeto),
    'por_categoria', (select coalesce(jsonb_agg(jsonb_build_object('tipo', x.tipo, 'categoria', x.categoria, 'total', x.total) order by x.tipo desc, x.categoria), '[]'::jsonb)
                      from (select l.tipo, cat.nome as categoria, sum(r.valor) as total
                            from public.fin_rateios r join public.fin_lancamentos l on l.id = r.lancamento_id
                            join public.fin_categorias cat on cat.id = l.categoria_id
                            where r.projeto_id = p_projeto group by l.tipo, cat.nome) x),
    'receitas', (select coalesce(sum(r.valor), 0) from public.fin_rateios r join public.fin_lancamentos l on l.id = r.lancamento_id where r.projeto_id = p_projeto and l.tipo = 'receita'),
    'despesas', (select coalesce(sum(r.valor), 0) from public.fin_rateios r join public.fin_lancamentos l on l.id = r.lancamento_id where r.projeto_id = p_projeto and l.tipo = 'despesa'),
    'saldo', (select coalesce(sum(case when l.tipo = 'receita' then r.valor else -r.valor end), 0)
              from public.fin_rateios r join public.fin_lancamentos l on l.id = r.lancamento_id where r.projeto_id = p_projeto)
  );
end;
$$;

-- Histórico de alterações de um registro (trilha de auditoria), com os campos que mudaram.
create or replace function public.historico_alteracoes(p_tabela text, p_registro uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select public.pode_ver_auditoria(p_tabela)) then raise exception 'Seu perfil não acessa este histórico.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'acao', a.acao, 'em', a.em, 'usuario', public.nome_profissional(a.usuario_id),
      'campos_alterados', (
        select coalesce(jsonb_agg(jsonb_build_object('campo', k.chave, 'antes', a.antes -> k.chave, 'depois', a.depois -> k.chave) order by k.chave), '[]'::jsonb)
        from (select distinct jsonb_object_keys(coalesce(a.antes, '{}'::jsonb) || coalesce(a.depois, '{}'::jsonb)) as chave) k
        where k.chave not in ('id', 'criado_em', 'criado_por', 'atualizado_em', 'atualizado_por')
          and (a.antes -> k.chave) is distinct from (a.depois -> k.chave)
          and not (a.antes is null and coalesce(a.depois -> k.chave, 'null'::jsonb) = 'null'::jsonb)
      )
    ) order by a.em desc, a.id desc), '[]'::jsonb)
    from public.auditoria a
    where a.tabela = p_tabela and a.registro_id = p_registro
  );
end;
$$;

-- 13. Receita do bazar ----------------------------------------------------------------------------------------------
-- Vendas do bazar com valor (saídas do estoque) que ainda não foram lançadas no financeiro.
-- Quando a saída se divide entre lotes, o valor fica só no primeiro movimento (018); as demais linhas ficam fora.
create or replace function public.fin_bazar_pendente()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa o financeiro.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'data', m.data, 'item', i.nome, 'quantidade', abs(m.quantidade), 'unidade', i.unidade,
      'valor', m.valor, 'observacao', m.observacao
    ) order by m.data, m.criado_em), '[]'::jsonb)
    from public.estoque_movimentos m
    join public.estoque_destinos d on d.id = m.destino_id
    join public.estoque_itens i on i.id = m.item_id
    where m.tipo = 'saida' and d.tipo = 'bazar' and m.valor > 0
      and not exists (select 1 from public.fin_bazar_vinculos v where v.movimento_id = m.id and not v.estornado)
  );
end;
$$;

create or replace function public.lancar_bazar_como_receita(p_movimentos uuid[], p_projeto uuid, p_categoria uuid, p_conta uuid, p_data date, p_descricao text)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_movimentos uuid[];
  v_nome text;
  v_situacao text;
  v_data date := coalesce(p_data, current_date);
  v_qtd integer;
  v_total numeric;
  v_de date;
  v_ate date;
  v_descricao text;
  v_id uuid;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo acessam o financeiro.' using errcode = '42501'; end if;
  select array_agg(distinct x) into v_movimentos from unnest(coalesce(p_movimentos, '{}'::uuid[])) as t(x) where x is not null;
  if v_movimentos is null or cardinality(v_movimentos) = 0 then raise exception 'Escolha ao menos uma venda do bazar.' using errcode = '23514'; end if;
  select nome, situacao into v_nome, v_situacao from public.fin_projetos where id = p_projeto for share;
  if v_nome is null then raise exception 'Projeto não encontrado.' using errcode = 'P0002'; end if;
  if v_situacao <> 'ativo' then
    raise exception '%', format('O projeto "%s" está encerrado ou arquivado e não recebe lançamentos.', v_nome) using errcode = '23514';
  end if;
  if p_categoria is null or not exists (select 1 from public.fin_categorias where id = p_categoria and ativo and tipo = 'receita') then
    raise exception 'Escolha uma categoria de receita.' using errcode = '23514';
  end if;
  if p_conta is not null and not exists (select 1 from public.fin_contas where id = p_conta and ativo) then
    raise exception 'Conta bancária não encontrada ou desativada.' using errcode = '23514';
  end if;
  if v_data > current_date then raise exception 'A data do lançamento não pode ser futura.' using errcode = '23514'; end if;

  -- Trava as vendas escolhidas para que duas pessoas não lancem a mesma venda ao mesmo tempo.
  perform 1 from public.estoque_movimentos where id = any (v_movimentos) order by id for update;
  select count(*), sum(m.valor), min(m.data), max(m.data) into v_qtd, v_total, v_de, v_ate
  from public.estoque_movimentos m
  join public.estoque_destinos d on d.id = m.destino_id
  where m.id = any (v_movimentos) and m.tipo = 'saida' and d.tipo = 'bazar' and m.valor > 0
    and not exists (select 1 from public.fin_bazar_vinculos v where v.movimento_id = m.id and not v.estornado);
  if v_qtd <> cardinality(v_movimentos) then
    raise exception 'Alguma venda já foi lançada ou não é do bazar. Atualize a lista.' using errcode = '23514';
  end if;

  v_descricao := left(coalesce(nullif(trim(p_descricao), ''),
    'Bazar: vendas de ' || to_char(v_de, 'DD/MM/YYYY') || ' a ' || to_char(v_ate, 'DD/MM/YYYY')), 200);
  if length(v_descricao) < 2 then raise exception 'Informe a descrição.' using errcode = '23514'; end if;

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, origem)
  values ('receita', v_data, v_descricao, v_total, p_categoria, p_conta, 'bazar')
  returning id into v_id;
  insert into public.fin_rateios (lancamento_id, projeto_id, centro_custo_id, percentual, valor)
  values (v_id, p_projeto, null, 100, v_total);
  insert into public.fin_bazar_vinculos (movimento_id, lancamento_id)
  select x, v_id from unnest(v_movimentos) as t(x);
  return v_id;
exception when unique_violation then raise exception 'Alguma venda já foi lançada. Atualize a lista.' using errcode = '23505';
end;
$$;

-- 14. Storage privado para os comprovantes ------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('financeiro-privado', 'financeiro-privado', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Caminho: lancamentos/{lancamento_id}/{uuid}.{ext}. Sem política de update.
drop policy if exists "financeiro le comprovantes" on storage.objects;
create policy "financeiro le comprovantes" on storage.objects
for select to authenticated
using (
  bucket_id = 'financeiro-privado'
  and (storage.foldername(name))[1] = 'lancamentos'
  and (select public.pode_gerir_financeiro())
);
drop policy if exists "financeiro envia comprovantes" on storage.objects;
create policy "financeiro envia comprovantes" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'financeiro-privado'
  and (storage.foldername(name))[1] = 'lancamentos'
  and (select public.pode_gerir_financeiro())
);
-- Só apaga arquivo enviado e não registrado (limpeza quando o registro falha).
drop policy if exists "financeiro remove comprovante nao registrado" on storage.objects;
create policy "financeiro remove comprovante nao registrado" on storage.objects
for delete to authenticated
using (
  bucket_id = 'financeiro-privado'
  and (storage.foldername(name))[1] = 'lancamentos'
  and (select public.pode_gerir_financeiro())
  and not (select public.comprovante_fin_registrado(name))
);

-- 15. Permissões das funções ----------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'salvar_fin_conta(uuid, text, text, text, text, boolean)',
    'salvar_fin_centro_custo(uuid, text, text, boolean)',
    'salvar_fin_categoria(uuid, text, text, boolean)',
    'salvar_fin_projeto(jsonb)',
    'alterar_situacao_fin_projeto(uuid, text, text)',
    'registrar_fin_lancamento(jsonb, jsonb)',
    'estornar_fin_lancamento(uuid, text)',
    'registrar_fin_comprovante(uuid, text, text)',
    'comprovante_fin_registrado(text)',
    'fin_painel()',
    'fin_lancamentos_lista(jsonb)',
    'fin_relatorio(jsonb)',
    'fin_projeto_detalhe(uuid)',
    'historico_alteracoes(text, uuid)',
    'fin_bazar_pendente()',
    'lancar_bazar_como_receita(uuid[], uuid, uuid, uuid, date, text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
