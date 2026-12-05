-- Sprint 8: inventário patrimonial (bens com número de patrimônio automático, categorias e localizações,
-- movimentações imutáveis — entrada, transferência, mudança de situação, baixa e reativação —, conferência por local,
-- documentos da nota fiscal em bucket privado e relatórios por categoria, origem, projeto, localização e situação).
-- Aplicar no SQL Editor depois da 021. É segura para repetir.
--
-- Decisões:
--  1. Só a coordenação (admin) e o administrativo acessam o patrimônio (pode_gerir_patrimonio).
--  2. Nenhuma tabela pat_* recebe insert, update ou delete direto: toda gravação passa por funções.
--  3. O número de patrimônio é uma identidade (generated always). Pode ter lacunas (uma gravação desfeita consome
--     um número) e nunca reaproveita números. A tela mostra o número com 5 dígitos (00001).
--  4. Localização e situação só mudam por movimentação (transferência, situação, baixa, reativação), que é imutável
--     e guarda os valores de e para. A edição do bem ignora essas chaves. Bem baixado não é editado nem movimentado:
--     antes, registra-se a reativação (com motivo).
--  5. Datas retroativas são aceitas, mas nunca antes da última movimentação do bem (a ordem fica sempre coerente).
--     A data de entrada pode ser corrigida na edição enquanto não passar da primeira movimentação posterior; nesse
--     caso a função acerta também a data da movimentação de entrada (única exceção à imutabilidade, feita pelo banco).
--  6. Permanência: total = (data da baixa ou hoje) − data de entrada. Por local, cada período vai da entrada,
--     transferência ou reativação até a próxima mudança de local, a baixa ou hoje. Se o bem foi baixado e
--     reativado, o intervalo em que esteve baixado não conta no tempo por local.
--  7. Ligações por chave estrangeira (sem copiar dados): projeto (fin_projetos), parceiro doador (parceiros) e a
--     despesa da compra (fin_lancamentos, só despesa que não seja estorno).
--  8. Conferência: uma por local e data (repetir no mesmo dia atualiza, sem duplicar). Só aceita bens não baixados
--     que estejam no local.
--  9. Documentos (nota fiscal, termo de doação) em bucket privado: PDF, JPEG ou PNG até 5 MB. Documento registrado
--     não pode ser apagado.
-- 10. Trilha de auditoria (020) em pat_bens, pat_categorias e pat_localizacoes.
-- As categorias e localizações criadas aqui são DADOS DE TESTE / ponto de partida; o Instituto ajusta pela tela.

-- 1. Permissão -------------------------------------------------------------------------------------------------
create or replace function public.pode_gerir_patrimonio()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select public.papel_atual()) in ('admin', 'administrativo'), false); $$;

revoke all on function public.pode_gerir_patrimonio() from public;
grant execute on function public.pode_gerir_patrimonio() to authenticated;

-- Histórico de alterações: mantém os ramos do financeiro (020) e de parceiros (021) e acrescenta o do patrimônio.
create or replace function public.pode_ver_auditoria(p_tabela text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when left(coalesce(p_tabela, ''), 4) = 'fin_' then (select public.pode_gerir_financeiro())
    when left(coalesce(p_tabela, ''), 4) = 'parc' then (select public.pode_gerir_parceiros())
    when left(coalesce(p_tabela, ''), 4) = 'pat_' then (select public.pode_gerir_patrimonio())
    else false
  end, false);
$$;
revoke all on function public.pode_ver_auditoria(text) from public;
grant execute on function public.pode_ver_auditoria(text) to authenticated;

-- 2. Tabelas -----------------------------------------------------------------------------------------------------
create table if not exists public.pat_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  descricao text,
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists pat_categorias_nome_idx on public.pat_categorias (lower(trim(nome)));

create table if not exists public.pat_localizacoes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  descricao text,
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists pat_localizacoes_nome_idx on public.pat_localizacoes (lower(trim(nome)));

create table if not exists public.pat_bens (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  descricao text not null check (length(trim(descricao)) between 2 and 200),
  categoria_id uuid not null references public.pat_categorias (id) on delete restrict,
  origem text not null check (origem in ('compra', 'doacao', 'projeto')),
  projeto_id uuid references public.fin_projetos (id) on delete restrict,
  parceiro_id uuid references public.parceiros (id) on delete restrict,
  lancamento_id uuid references public.fin_lancamentos (id) on delete restrict,
  valor_referencia numeric(14,2) check (valor_referencia >= 0),
  documento_numero text,
  data_entrada date not null,
  localizacao_id uuid not null references public.pat_localizacoes (id) on delete restrict,
  situacao text not null default 'em_uso' check (situacao in ('em_uso', 'guardado', 'manutencao', 'baixado')),
  data_baixa date,
  motivo_baixa text check (motivo_baixa in ('doacao', 'descarte', 'furto_perda', 'venda', 'outro')),
  responsavel text,
  observacao text,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
alter table public.pat_bens drop constraint if exists pat_bens_origem_projeto;
alter table public.pat_bens add constraint pat_bens_origem_projeto check ((origem = 'projeto') <= (projeto_id is not null));
alter table public.pat_bens drop constraint if exists pat_bens_baixa_coerente;
alter table public.pat_bens add constraint pat_bens_baixa_coerente check ((situacao = 'baixado') = (data_baixa is not null and motivo_baixa is not null));
create index if not exists pat_bens_categoria_idx on public.pat_bens (categoria_id);
create index if not exists pat_bens_localizacao_idx on public.pat_bens (localizacao_id);
create index if not exists pat_bens_situacao_idx on public.pat_bens (situacao);
create index if not exists pat_bens_projeto_idx on public.pat_bens (projeto_id) where projeto_id is not null;
create index if not exists pat_bens_parceiro_idx on public.pat_bens (parceiro_id) where parceiro_id is not null;

-- Movimentações: imutáveis (só a função grava).
create table if not exists public.pat_movimentacoes (
  id uuid primary key default gen_random_uuid(),
  bem_id uuid not null references public.pat_bens (id) on delete restrict,
  tipo text not null check (tipo in ('entrada', 'transferencia', 'situacao', 'baixa', 'reativacao')),
  data date not null,
  localizacao_de uuid references public.pat_localizacoes (id) on delete restrict,
  localizacao_para uuid references public.pat_localizacoes (id) on delete restrict,
  situacao_de text,
  situacao_para text,
  motivo text,
  motivo_baixa text check (motivo_baixa in ('doacao', 'descarte', 'furto_perda', 'venda', 'outro')),
  responsavel text,
  registrado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now()
);
alter table public.pat_movimentacoes drop constraint if exists pat_mov_motivo;
alter table public.pat_movimentacoes add constraint pat_mov_motivo check (tipo = 'entrada' or nullif(trim(motivo), '') is not null);
create index if not exists pat_movimentacoes_bem_idx on public.pat_movimentacoes (bem_id, data, criado_em);

create table if not exists public.pat_documentos (
  id uuid primary key default gen_random_uuid(),
  bem_id uuid not null references public.pat_bens (id) on delete restrict,
  storage_path text not null unique,
  nome_arquivo text,
  enviado_por uuid default auth.uid() references auth.users (id),
  enviado_em timestamptz not null default now()
);
create index if not exists pat_documentos_bem_idx on public.pat_documentos (bem_id);

create table if not exists public.pat_conferencias (
  id uuid primary key default gen_random_uuid(),
  localizacao_id uuid not null references public.pat_localizacoes (id) on delete restrict,
  data date not null,
  observacao text,
  registrado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  unique (localizacao_id, data)
);

create table if not exists public.pat_conferencia_itens (
  conferencia_id uuid not null references public.pat_conferencias (id) on delete restrict,
  bem_id uuid not null references public.pat_bens (id) on delete restrict,
  encontrado boolean not null,
  observacao text,
  primary key (conferencia_id, bem_id)
);
create index if not exists pat_conferencia_itens_bem_idx on public.pat_conferencia_itens (bem_id);

-- 3. Dados iniciais (de teste; o Instituto ajusta pela tela) ---------------------------------------------------------
insert into public.pat_categorias (nome) values
  ('Mobiliário'), ('Eletrônicos e informática'), ('Eletrodomésticos'), ('Material esportivo'), ('Instrumentos musicais')
on conflict do nothing;
insert into public.pat_localizacoes (nome) values ('Recepção'), ('Sala 1'), ('Cozinha'), ('Almoxarifado')
on conflict do nothing;

-- 4. Auditoria dos bens e cadastros ------------------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['pat_bens', 'pat_categorias', 'pat_localizacoes'] loop
    execute format('drop trigger if exists auditoria_%s on public.%I', t, t);
    execute format('create trigger auditoria_%s after insert or update on public.%I for each row execute function public.registrar_auditoria()', t, t);
  end loop;
end $$;

-- 5. Regras de acesso: só leitura para o patrimônio; nenhuma escrita direta -------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['pat_categorias', 'pat_localizacoes', 'pat_bens', 'pat_movimentacoes', 'pat_documentos',
                           'pat_conferencias', 'pat_conferencia_itens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "patrimonio leitura" on public.%I', t);
    execute format('create policy "patrimonio leitura" on public.%I for select to authenticated using ((select public.pode_gerir_patrimonio()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- 6. Cadastros: categorias e localizações --------------------------------------------------------------------------------
create or replace function public.salvar_pat_categoria(p_id uuid, p_nome text, p_ativo boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Somente a coordenação e o administrativo gerenciam o patrimônio.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome da categoria.' using errcode = '23514'; end if;
  if length(v_nome) > 80 then raise exception 'O nome da categoria pode ter até 80 caracteres.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.pat_categorias (nome, ativo) values (v_nome, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.pat_categorias set nome = v_nome, ativo = coalesce(p_ativo, ativo), atualizado_por = auth.uid(), atualizado_em = now()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Categoria não encontrada.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe uma categoria com este nome.' using errcode = '23505';
end;
$$;

create or replace function public.salvar_pat_localizacao(p_id uuid, p_nome text, p_descricao text, p_ativo boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Somente a coordenação e o administrativo gerenciam o patrimônio.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do local.' using errcode = '23514'; end if;
  if length(v_nome) > 80 then raise exception 'O nome do local pode ter até 80 caracteres.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.pat_localizacoes (nome, descricao, ativo)
    values (v_nome, nullif(trim(p_descricao), ''), coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.pat_localizacoes set nome = v_nome, descricao = nullif(trim(p_descricao), ''), ativo = coalesce(p_ativo, ativo),
      atualizado_por = auth.uid(), atualizado_em = now()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Local não encontrado.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe um local com este nome.' using errcode = '23505';
end;
$$;

-- 7. Bem: cadastro e edição -------------------------------------------------------------------------------------------------
-- p_dados: {id, descricao, categoria_id, origem, projeto_id, parceiro_id, lancamento_id, valor_referencia, documento_numero,
--           data_entrada, localizacao_id, situacao, responsavel, observacao}
-- Na criação grava também a movimentação de entrada. Na edição, localizacao_id e situacao são ignorados.
create or replace function public.salvar_bem(p_dados jsonb)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_d jsonb := coalesce(p_dados, '{}'::jsonb);
  v_id uuid := nullif(v_d ->> 'id', '')::uuid;
  v_descricao text := trim(coalesce(v_d ->> 'descricao', ''));
  v_categoria uuid := nullif(v_d ->> 'categoria_id', '')::uuid;
  v_origem text := nullif(v_d ->> 'origem', '');
  v_projeto uuid := nullif(v_d ->> 'projeto_id', '')::uuid;
  v_parceiro uuid := nullif(v_d ->> 'parceiro_id', '')::uuid;
  v_lancamento uuid := nullif(v_d ->> 'lancamento_id', '')::uuid;
  v_valor numeric := round(nullif(v_d ->> 'valor_referencia', '')::numeric, 2);
  v_data date := nullif(v_d ->> 'data_entrada', '')::date;
  v_local uuid := nullif(v_d ->> 'localizacao_id', '')::uuid;
  v_situacao text := coalesce(nullif(v_d ->> 'situacao', ''), 'em_uso');
  v_responsavel text := nullif(trim(coalesce(v_d ->> 'responsavel', '')), '');
  v_atual public.pat_bens%rowtype;
  v_primeira date;
  v_tipo_lanc text;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Somente a coordenação e o administrativo gerenciam o patrimônio.' using errcode = '42501'; end if;
  if v_id is not null then
    select * into v_atual from public.pat_bens where id = v_id for update;
    if not found then raise exception 'Bem não encontrado.' using errcode = 'P0002'; end if;
    if v_atual.situacao = 'baixado' then raise exception 'Bem baixado não pode ser editado.' using errcode = '23514'; end if;
  end if;
  if length(v_descricao) < 2 then raise exception 'Informe a descrição do bem.' using errcode = '23514'; end if;
  if length(v_descricao) > 200 then raise exception 'A descrição pode ter até 200 caracteres.' using errcode = '23514'; end if;
  -- Uma categoria desativada depois do cadastro não impede editar o bem; só não pode ser escolhida de novo.
  if v_categoria is null or not exists (select 1 from public.pat_categorias where id = v_categoria
                                          and (ativo or v_categoria is not distinct from v_atual.categoria_id)) then
    raise exception 'Escolha a categoria.' using errcode = '23514';
  end if;
  if v_origem is null or v_origem not in ('compra', 'doacao', 'projeto') then raise exception 'Origem inválida.' using errcode = '23514'; end if;
  if v_origem = 'projeto' and v_projeto is null then raise exception 'Informe o projeto de origem.' using errcode = '23514'; end if;
  if v_projeto is not null and not exists (select 1 from public.fin_projetos where id = v_projeto) then
    raise exception 'Projeto não encontrado.' using errcode = 'P0002';
  end if;
  if v_parceiro is not null and not exists (select 1 from public.parceiros where id = v_parceiro) then
    raise exception 'Parceiro não encontrado.' using errcode = 'P0002';
  end if;
  if v_lancamento is not null then
    select case when estorno_de is null then tipo else 'estorno' end into v_tipo_lanc from public.fin_lancamentos where id = v_lancamento;
    if v_tipo_lanc is null then raise exception 'Lançamento não encontrado.' using errcode = 'P0002'; end if;
    if v_tipo_lanc <> 'despesa' then raise exception 'O lançamento informado não é uma despesa.' using errcode = '23514'; end if;
  end if;
  if v_valor is not null and v_valor < 0 then raise exception 'O valor de referência não pode ser negativo.' using errcode = '23514'; end if;
  if v_data is null then raise exception 'Informe a data de entrada.' using errcode = '23514'; end if;
  if v_data > current_date then raise exception 'A data de entrada não pode ser futura.' using errcode = '23514'; end if;

  if v_id is null then
    if v_local is null or not exists (select 1 from public.pat_localizacoes where id = v_local and ativo) then
      raise exception 'Escolha a localização.' using errcode = '23514';
    end if;
    if v_situacao not in ('em_uso', 'guardado', 'manutencao') then raise exception 'Situação inicial inválida.' using errcode = '23514'; end if;
    insert into public.pat_bens (descricao, categoria_id, origem, projeto_id, parceiro_id, lancamento_id, valor_referencia,
                                 documento_numero, data_entrada, localizacao_id, situacao, responsavel, observacao)
    values (v_descricao, v_categoria, v_origem, v_projeto, v_parceiro, v_lancamento, v_valor,
            nullif(trim(v_d ->> 'documento_numero'), ''), v_data, v_local, v_situacao, v_responsavel, nullif(trim(v_d ->> 'observacao'), ''))
    returning id into v_id;
    insert into public.pat_movimentacoes (bem_id, tipo, data, localizacao_para, situacao_para, responsavel)
    values (v_id, 'entrada', v_data, v_local, v_situacao, v_responsavel);
  else
    if v_data <> v_atual.data_entrada then
      select min(data) into v_primeira from public.pat_movimentacoes where bem_id = v_id and tipo <> 'entrada';
      if v_primeira is not null and v_data > v_primeira then
        raise exception '%', format('A data de entrada não pode ser posterior à primeira movimentação (%s).', to_char(v_primeira, 'DD/MM/YYYY')) using errcode = '23514';
      end if;
      update public.pat_movimentacoes set data = v_data where bem_id = v_id and tipo = 'entrada';
    end if;
    update public.pat_bens set descricao = v_descricao, categoria_id = v_categoria, origem = v_origem, projeto_id = v_projeto,
      parceiro_id = v_parceiro, lancamento_id = v_lancamento, valor_referencia = v_valor,
      documento_numero = nullif(trim(v_d ->> 'documento_numero'), ''), data_entrada = v_data, responsavel = v_responsavel,
      observacao = nullif(trim(v_d ->> 'observacao'), ''), atualizado_por = auth.uid(), atualizado_em = now()
    where id = v_id;
  end if;
  return v_id;
end;
$$;

-- 8. Movimentação: transferência, situação, baixa e reativação ---------------------------------------------------------------
-- p_dados: {tipo, data, localizacao_id, situacao, motivo, motivo_baixa, responsavel}
create or replace function public.movimentar_bem(p_bem uuid, p_dados jsonb)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_d jsonb := coalesce(p_dados, '{}'::jsonb);
  v_tipo text := nullif(v_d ->> 'tipo', '');
  v_data date := nullif(v_d ->> 'data', '')::date;
  v_local uuid := nullif(v_d ->> 'localizacao_id', '')::uuid;
  v_situacao text := nullif(v_d ->> 'situacao', '');
  v_motivo text := nullif(trim(coalesce(v_d ->> 'motivo', '')), '');
  v_motivo_baixa text := nullif(v_d ->> 'motivo_baixa', '');
  v_responsavel text := nullif(trim(coalesce(v_d ->> 'responsavel', '')), '');
  v_bem public.pat_bens%rowtype;
  v_ultima date;
  v_novo_local uuid;
  v_nova_situacao text;
  v_id uuid;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Somente a coordenação e o administrativo gerenciam o patrimônio.' using errcode = '42501'; end if;
  if v_tipo is null or v_tipo not in ('transferencia', 'situacao', 'baixa', 'reativacao') then
    raise exception 'Tipo de movimentação inválido.' using errcode = '23514';
  end if;
  select * into v_bem from public.pat_bens where id = p_bem for update;
  if not found then raise exception 'Bem não encontrado.' using errcode = 'P0002'; end if;
  if v_bem.situacao = 'baixado' and v_tipo <> 'reativacao' then
    raise exception 'Bem baixado: registre a reativação antes de movimentar.' using errcode = '23514';
  end if;
  if v_data is null then raise exception 'Informe a data.' using errcode = '23514'; end if;
  if v_data > current_date then raise exception 'A data não pode ser futura.' using errcode = '23514'; end if;
  select max(data) into v_ultima from public.pat_movimentacoes where bem_id = p_bem;
  if v_ultima is not null and v_data < v_ultima then
    raise exception '%', format('A data não pode ser anterior à última movimentação (%s).', to_char(v_ultima, 'DD/MM/YYYY')) using errcode = '23514';
  end if;

  v_novo_local := v_bem.localizacao_id;
  v_nova_situacao := v_bem.situacao;
  if v_tipo = 'transferencia' then
    if v_local is null or not exists (select 1 from public.pat_localizacoes where id = v_local and ativo) then
      raise exception 'Escolha o novo local.' using errcode = '23514';
    end if;
    if v_local = v_bem.localizacao_id then raise exception 'O bem já está neste local.' using errcode = '23514'; end if;
    v_novo_local := v_local;
  elsif v_tipo = 'situacao' then
    if v_situacao = 'baixado' then raise exception 'Para baixar o bem use “Baixa”.' using errcode = '23514'; end if;
    if v_situacao is null or v_situacao not in ('em_uso', 'guardado', 'manutencao') then raise exception 'Escolha a nova situação.' using errcode = '23514'; end if;
    if v_situacao = v_bem.situacao then raise exception 'O bem já está nesta situação.' using errcode = '23514'; end if;
    v_nova_situacao := v_situacao;
  elsif v_tipo = 'baixa' then
    if v_motivo_baixa is null or v_motivo_baixa not in ('doacao', 'descarte', 'furto_perda', 'venda', 'outro') then
      raise exception 'Escolha o motivo da baixa.' using errcode = '23514';
    end if;
    v_nova_situacao := 'baixado';
  else
    if v_bem.situacao <> 'baixado' then raise exception 'Este bem não está baixado.' using errcode = '23514'; end if;
    if v_situacao is null or v_situacao not in ('em_uso', 'guardado', 'manutencao') then raise exception 'Escolha a situação do bem reativado.' using errcode = '23514'; end if;
    if v_local is null or not exists (select 1 from public.pat_localizacoes where id = v_local and ativo) then
      raise exception 'Escolha a localização.' using errcode = '23514';
    end if;
    v_novo_local := v_local;
    v_nova_situacao := v_situacao;
  end if;
  if v_motivo is null then raise exception 'Informe o motivo.' using errcode = '23514'; end if;

  insert into public.pat_movimentacoes (bem_id, tipo, data, localizacao_de, localizacao_para, situacao_de, situacao_para,
                                        motivo, motivo_baixa, responsavel)
  values (p_bem, v_tipo, v_data, v_bem.localizacao_id, v_novo_local, v_bem.situacao, v_nova_situacao,
          v_motivo, case when v_tipo = 'baixa' then v_motivo_baixa end, v_responsavel)
  returning id into v_id;

  update public.pat_bens set
    localizacao_id = v_novo_local,
    situacao = v_nova_situacao,
    data_baixa = case when v_tipo = 'baixa' then v_data when v_tipo = 'reativacao' then null else data_baixa end,
    motivo_baixa = case when v_tipo = 'baixa' then v_motivo_baixa when v_tipo = 'reativacao' then null else motivo_baixa end,
    responsavel = coalesce(v_responsavel, responsavel),
    atualizado_por = auth.uid(), atualizado_em = now()
  where id = p_bem;
  return v_id;
end;
$$;

-- 9. Documentos (nota fiscal, termo de doação) ----------------------------------------------------------------------------
create or replace function public.registrar_documento_bem(p_bem uuid, p_caminho text, p_nome text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Somente a coordenação e o administrativo gerenciam o patrimônio.' using errcode = '42501'; end if;
  if p_bem is null or p_caminho is null or position('..' in p_caminho) > 0
     or left(p_caminho, length('bens/' || p_bem::text || '/')) <> 'bens/' || p_bem::text || '/' then
    raise exception 'Caminho de arquivo inválido.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.pat_bens where id = p_bem) then raise exception 'Bem não encontrado.' using errcode = 'P0002'; end if;
  insert into public.pat_documentos (bem_id, storage_path, nome_arquivo)
  values (p_bem, p_caminho, nullif(left(trim(coalesce(p_nome, '')), 200), ''))
  returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'Este arquivo já foi registrado.' using errcode = '23505';
end;
$$;

-- Usada na política de remoção do Storage: um documento registrado não pode ser apagado.
create or replace function public.documento_bem_registrado(p_caminho text)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.pat_documentos where storage_path = p_caminho); $$;

-- 10. Consultas ------------------------------------------------------------------------------------------------------------------
-- Interna (sem grant): bens filtrados no formato da lista. Usada por pat_bens_lista, pat_relatorio e pat_bem_detalhe,
-- que conferem a permissão antes. p_filtros: {busca, categoria_id, localizacao_id, situacao, origem, projeto_id,
-- parceiro_id, entrada_de, entrada_ate, id}. situacao vazia = todos menos baixados; 'todas' = todos.
create or replace function public.pat_bens_itens(p_filtros jsonb)
returns jsonb language plpgsql stable set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_f jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_busca text := lower(nullif(trim(coalesce(v_f ->> 'busca', '')), ''));
  v_numero text;
  v_categoria uuid := nullif(v_f ->> 'categoria_id', '')::uuid;
  v_local uuid := nullif(v_f ->> 'localizacao_id', '')::uuid;
  v_situacao text := nullif(v_f ->> 'situacao', '');
  v_origem text := nullif(v_f ->> 'origem', '');
  v_projeto uuid := nullif(v_f ->> 'projeto_id', '')::uuid;
  v_parceiro uuid := nullif(v_f ->> 'parceiro_id', '')::uuid;
  v_de date := nullif(v_f ->> 'entrada_de', '')::date;
  v_ate date := nullif(v_f ->> 'entrada_ate', '')::date;
  v_id uuid := nullif(v_f ->> 'id', '')::uuid;
  v_hoje date := current_date;
begin
  -- Número de patrimônio digitado com ou sem zeros à esquerda (00012 ou 12).
  if v_busca ~ '^\d+$' then v_numero := coalesce(nullif(ltrim(v_busca, '0'), ''), '0'); end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'numero', b.numero, 'descricao', b.descricao,
      'categoria_id', b.categoria_id, 'categoria', c.nome,
      'origem', b.origem, 'projeto_id', b.projeto_id, 'projeto', pr.nome, 'parceiro_id', b.parceiro_id, 'parceiro', pa.nome,
      'parceiro_tipo', pa.tipo, 'parceiro_cidade', pa.cidade,
      'lancamento_id', b.lancamento_id, 'lancamento_numero', l.numero,
      'valor_referencia', b.valor_referencia, 'documento_numero', b.documento_numero, 'data_entrada', b.data_entrada,
      'localizacao_id', b.localizacao_id, 'localizacao', lo.nome, 'situacao', b.situacao,
      'data_baixa', b.data_baixa, 'motivo_baixa', b.motivo_baixa, 'responsavel', b.responsavel, 'observacao', b.observacao,
      'permanencia_dias', coalesce(b.data_baixa, v_hoje) - b.data_entrada,
      'ultima_conferencia', (select jsonb_build_object('data', pc.data, 'encontrado', ci.encontrado)
                             from public.pat_conferencia_itens ci join public.pat_conferencias pc on pc.id = ci.conferencia_id
                             where ci.bem_id = b.id order by pc.data desc, pc.criado_em desc limit 1),
      'qtd_documentos', (select count(*) from public.pat_documentos d where d.bem_id = b.id),
      'criado_em', b.criado_em, 'atualizado_em', b.atualizado_em
    ) order by b.numero), '[]'::jsonb)
    from public.pat_bens b
    join public.pat_categorias c on c.id = b.categoria_id
    join public.pat_localizacoes lo on lo.id = b.localizacao_id
    left join public.fin_projetos pr on pr.id = b.projeto_id
    left join public.parceiros pa on pa.id = b.parceiro_id
    left join public.fin_lancamentos l on l.id = b.lancamento_id
    where (v_id is null or b.id = v_id)
      and (v_situacao = 'todas' or (v_situacao is null and b.situacao <> 'baixado') or b.situacao = v_situacao)
      and (v_categoria is null or b.categoria_id = v_categoria)
      and (v_local is null or b.localizacao_id = v_local)
      and (v_origem is null or b.origem = v_origem)
      and (v_projeto is null or b.projeto_id = v_projeto)
      and (v_parceiro is null or b.parceiro_id = v_parceiro)
      and (v_de is null or b.data_entrada >= v_de)
      and (v_ate is null or b.data_entrada <= v_ate)
      and (v_busca is null or position(v_busca in lower(b.descricao)) > 0 or b.numero::text = v_numero
           or position(v_busca in lower(coalesce(b.documento_numero, ''))) > 0)
  );
end;
$$;
revoke all on function public.pat_bens_itens(jsonb) from public, anon, authenticated;

create or replace function public.pat_bens_lista(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Seu perfil não acessa o patrimônio.' using errcode = '42501'; end if;
  return public.pat_bens_itens(coalesce(p_filtros, '{}'::jsonb) - 'id');
end;
$$;

-- Ficha do bem: dados, movimentações em ordem cronológica, documentos, conferências e tempo em cada local.
create or replace function public.pat_bem_detalhe(p_bem uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_bem jsonb; v_hoje date := current_date;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Seu perfil não acessa o patrimônio.' using errcode = '42501'; end if;
  v_bem := public.pat_bens_itens(jsonb_build_object('id', p_bem, 'situacao', 'todas')) -> 0;
  if v_bem is null then raise exception 'Bem não encontrado.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'bem', v_bem || jsonb_build_object(
      'criado_por', (select public.nome_profissional(b.criado_por) from public.pat_bens b where b.id = p_bem),
      'atualizado_por', (select public.nome_profissional(b.atualizado_por) from public.pat_bens b where b.id = p_bem)),
    'movimentacoes', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id, 'tipo', m.tipo, 'data', m.data,
        'localizacao_de', ld.nome, 'localizacao_para', lp.nome, 'situacao_de', m.situacao_de, 'situacao_para', m.situacao_para,
        'motivo', m.motivo, 'motivo_baixa', m.motivo_baixa, 'responsavel', m.responsavel,
        'registrado_por', public.nome_profissional(m.registrado_por), 'criado_em', m.criado_em
      ) order by m.data, m.criado_em), '[]'::jsonb)
      from public.pat_movimentacoes m
      left join public.pat_localizacoes ld on ld.id = m.localizacao_de
      left join public.pat_localizacoes lp on lp.id = m.localizacao_para
      where m.bem_id = p_bem),
    'documentos', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'caminho', d.storage_path, 'nome', d.nome_arquivo,
        'enviado_por', public.nome_profissional(d.enviado_por), 'enviado_em', d.enviado_em) order by d.enviado_em), '[]'::jsonb)
      from public.pat_documentos d where d.bem_id = p_bem),
    'conferencias', (select coalesce(jsonb_agg(jsonb_build_object('data', pc.data, 'localizacao', lo.nome, 'encontrado', ci.encontrado,
        'observacao', ci.observacao, 'registrado_por', public.nome_profissional(pc.registrado_por)) order by pc.data desc, pc.criado_em desc), '[]'::jsonb)
      from public.pat_conferencia_itens ci
      join public.pat_conferencias pc on pc.id = ci.conferencia_id
      join public.pat_localizacoes lo on lo.id = pc.localizacao_id
      where ci.bem_id = p_bem),
    -- Cada período começa numa movimentação que define o local (entrada, transferência, reativação) e vai até a
    -- próxima delas, a primeira baixa depois do início ou hoje (o que vier antes).
    'permanencia_por_local', (
      with locais as (
        select m.localizacao_para as local_id, m.data as de, m.criado_em,
               lead(m.data) over (order by m.data, m.criado_em) as proxima
        from public.pat_movimentacoes m
        where m.bem_id = p_bem and m.tipo in ('entrada', 'transferencia', 'reativacao')
      ), periodos as (
        select x.local_id, x.de,
               least(coalesce(x.proxima, v_hoje), coalesce((
                 select min(b.data) from public.pat_movimentacoes b
                 where b.bem_id = p_bem and b.tipo = 'baixa' and (b.data, b.criado_em) >= (x.de, x.criado_em)), v_hoje)) as ate
        from locais x
      )
      select coalesce(jsonb_agg(jsonb_build_object('localizacao_id', s.local_id, 'localizacao', lo.nome, 'dias', s.dias,
               'periodos', s.periodos) order by s.primeiro), '[]'::jsonb)
      from (
        select p.local_id, sum(greatest(p.ate - p.de, 0)) as dias, min(p.de) as primeiro,
               jsonb_agg(jsonb_build_object('de', p.de, 'ate', p.ate, 'dias', greatest(p.ate - p.de, 0)) order by p.de) as periodos
        from periodos p group by p.local_id
      ) s
      join public.pat_localizacoes lo on lo.id = s.local_id
    )
  );
end;
$$;

-- Conferência de um local numa data: bens não baixados que estão no local, o item já conferido nessa data (se houver)
-- e a data da última conferência de cada bem.
create or replace function public.pat_conferencia_local(p_local uuid, p_data date)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_data date := coalesce(p_data, current_date); v_nome text; v_conf public.pat_conferencias%rowtype;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Seu perfil não acessa o patrimônio.' using errcode = '42501'; end if;
  select nome into v_nome from public.pat_localizacoes where id = p_local;
  if v_nome is null then raise exception 'Local não encontrado.' using errcode = 'P0002'; end if;
  select * into v_conf from public.pat_conferencias where localizacao_id = p_local and data = v_data;
  return jsonb_build_object(
    'local', jsonb_build_object('id', p_local, 'nome', v_nome),
    'data', v_data,
    'conferencia', case when v_conf.id is null then null else jsonb_build_object('id', v_conf.id, 'observacao', v_conf.observacao,
                     'registrado_por', public.nome_profissional(v_conf.registrado_por), 'criado_em', v_conf.criado_em) end,
    'bens', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'numero', b.numero, 'descricao', b.descricao, 'categoria', c.nome, 'situacao', b.situacao, 'responsavel', b.responsavel,
        'item', (select jsonb_build_object('encontrado', ci.encontrado, 'observacao', ci.observacao)
                 from public.pat_conferencia_itens ci where ci.conferencia_id = v_conf.id and ci.bem_id = b.id),
        'ultima_conferencia', (select max(pc.data) from public.pat_conferencia_itens ci join public.pat_conferencias pc on pc.id = ci.conferencia_id
                               where ci.bem_id = b.id)
      ) order by b.numero), '[]'::jsonb)
      from public.pat_bens b join public.pat_categorias c on c.id = b.categoria_id
      where b.localizacao_id = p_local and b.situacao <> 'baixado')
  );
end;
$$;

-- p_itens: [{bem_id, encontrado, observacao}]. Uma conferência por local e data: repetir atualiza (sem duplicar).
create or replace function public.registrar_conferencia(p_local uuid, p_data date, p_observacao text, p_itens jsonb)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_itens jsonb := case when jsonb_typeof(p_itens) = 'array' then p_itens else '[]'::jsonb end;
  v_item jsonb;
  v_bem uuid;
  v_numero integer;
  v_local_bem uuid;
  v_situacao text;
  v_encontrado boolean;
  v_id uuid;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Somente a coordenação e o administrativo gerenciam o patrimônio.' using errcode = '42501'; end if;
  if not exists (select 1 from public.pat_localizacoes where id = p_local) then raise exception 'Local não encontrado.' using errcode = 'P0002'; end if;
  if p_data is null then raise exception 'Informe a data.' using errcode = '23514'; end if;
  if p_data > current_date then raise exception 'A data não pode ser futura.' using errcode = '23514'; end if;
  if jsonb_array_length(v_itens) = 0 then raise exception 'Marque ao menos um bem.' using errcode = '23514'; end if;

  for v_item in select e from jsonb_array_elements(v_itens) as t(e) loop
    v_bem := nullif(v_item ->> 'bem_id', '')::uuid;
    v_numero := null; v_local_bem := null; v_situacao := null;
    select numero, localizacao_id, situacao into v_numero, v_local_bem, v_situacao from public.pat_bens where id = v_bem;
    if v_numero is null then raise exception 'Bem não encontrado.' using errcode = 'P0002'; end if;
    if v_local_bem <> p_local or v_situacao = 'baixado' then
      raise exception '%', format('O bem %s não está neste local.', lpad(v_numero::text, 5, '0')) using errcode = '23514';
    end if;
    if jsonb_typeof(v_item -> 'encontrado') is distinct from 'boolean' then
      raise exception 'Marque se cada bem foi encontrado.' using errcode = '23514';
    end if;
  end loop;

  insert into public.pat_conferencias (localizacao_id, data, observacao)
  values (p_local, p_data, nullif(trim(p_observacao), ''))
  on conflict (localizacao_id, data) do update set observacao = excluded.observacao, registrado_por = auth.uid()
  returning id into v_id;

  for v_item in select e from jsonb_array_elements(v_itens) as t(e) loop
    v_bem := (v_item ->> 'bem_id')::uuid;
    v_encontrado := (v_item ->> 'encontrado')::boolean;
    insert into public.pat_conferencia_itens (conferencia_id, bem_id, encontrado, observacao)
    values (v_id, v_bem, v_encontrado, nullif(trim(v_item ->> 'observacao'), ''))
    on conflict (conferencia_id, bem_id) do update set encontrado = excluded.encontrado, observacao = excluded.observacao;
  end loop;
  return v_id;
end;
$$;

-- Relatório: totais (quantidade e valor de referência) por categoria, origem, projeto, localização e situação,
-- mais a lista dos bens filtrados (mesmos filtros de pat_bens_lista).
create or replace function public.pat_relatorio(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_bens jsonb;
begin
  if not (select public.pode_gerir_patrimonio()) then raise exception 'Seu perfil não acessa o patrimônio.' using errcode = '42501'; end if;
  v_bens := public.pat_bens_itens(coalesce(p_filtros, '{}'::jsonb) - 'id');
  return (
    with b as (
      select e ->> 'categoria' as categoria,
             case e ->> 'origem' when 'compra' then 'Compra' when 'doacao' then 'Doação' when 'projeto' then 'Projeto' else e ->> 'origem' end as origem,
             coalesce(e ->> 'projeto', 'Sem projeto') as projeto,
             e ->> 'localizacao' as localizacao,
             case e ->> 'situacao' when 'em_uso' then 'Em uso' when 'guardado' then 'Guardado' when 'manutencao' then 'Em manutenção'
                                   when 'baixado' then 'Baixado' else e ->> 'situacao' end as situacao,
             coalesce(nullif(e ->> 'valor_referencia', '')::numeric, 0) as valor
      from jsonb_array_elements(v_bens) as t(e)
    )
    select jsonb_build_object(
      'por_categoria', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', x.r, 'quantidade', x.q, 'valor_total', x.v) order by x.r), '[]'::jsonb)
                        from (select categoria as r, count(*) as q, sum(valor) as v from b group by categoria) x),
      'por_origem', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', x.r, 'quantidade', x.q, 'valor_total', x.v) order by x.r), '[]'::jsonb)
                     from (select origem as r, count(*) as q, sum(valor) as v from b group by origem) x),
      'por_projeto', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', x.r, 'quantidade', x.q, 'valor_total', x.v) order by x.r = 'Sem projeto', x.r), '[]'::jsonb)
                      from (select projeto as r, count(*) as q, sum(valor) as v from b group by projeto) x),
      'por_localizacao', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', x.r, 'quantidade', x.q, 'valor_total', x.v) order by x.r), '[]'::jsonb)
                          from (select localizacao as r, count(*) as q, sum(valor) as v from b group by localizacao) x),
      'por_situacao', (select coalesce(jsonb_agg(jsonb_build_object('rotulo', x.r, 'quantidade', x.q, 'valor_total', x.v) order by x.r), '[]'::jsonb)
                       from (select situacao as r, count(*) as q, sum(valor) as v from b group by situacao) x),
      'bens', v_bens
    )
  );
end;
$$;

-- 11. Storage privado para os documentos dos bens ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('patrimonio-privado', 'patrimonio-privado', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Caminho: bens/{bem_id}/{uuid}.{ext}. Sem política de update.
drop policy if exists "patrimonio le documentos" on storage.objects;
create policy "patrimonio le documentos" on storage.objects
for select to authenticated
using (
  bucket_id = 'patrimonio-privado'
  and (storage.foldername(name))[1] = 'bens'
  and (select public.pode_gerir_patrimonio())
);
drop policy if exists "patrimonio envia documentos" on storage.objects;
create policy "patrimonio envia documentos" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'patrimonio-privado'
  and (storage.foldername(name))[1] = 'bens'
  and (select public.pode_gerir_patrimonio())
);
-- Só apaga arquivo enviado e não registrado (limpeza quando o registro falha).
drop policy if exists "patrimonio remove documento nao registrado" on storage.objects;
create policy "patrimonio remove documento nao registrado" on storage.objects
for delete to authenticated
using (
  bucket_id = 'patrimonio-privado'
  and (storage.foldername(name))[1] = 'bens'
  and (select public.pode_gerir_patrimonio())
  and not (select public.documento_bem_registrado(name))
);

-- 12. Permissões das funções ----------------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'salvar_pat_categoria(uuid, text, boolean)',
    'salvar_pat_localizacao(uuid, text, text, boolean)',
    'salvar_bem(jsonb)',
    'movimentar_bem(uuid, jsonb)',
    'registrar_documento_bem(uuid, text, text)',
    'documento_bem_registrado(text)',
    'pat_bens_lista(jsonb)',
    'pat_bem_detalhe(uuid)',
    'pat_conferencia_local(uuid, date)',
    'registrar_conferencia(uuid, date, text, jsonb)',
    'pat_relatorio(jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
