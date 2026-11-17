-- Sprint 5: estoque, doações recebidas e bazar.
-- Aplicar no SQL Editor depois da 017. É segura para repetir.
--
-- Decisões (recomendações enviadas ao Instituto para validação):
--  1. Coordenação e administrativo fazem tudo; a recepção registra entradas e saídas.
--  2. Unidade de medida escolhida por item.
--  3. Cada entrada vira um lote (com validade quando perecível); a saída usa primeiro o que vence antes.
--  4. Doação a família pode ser ligada à pessoa do cadastro.
--  5. Bazar/venda registra quantidade e, opcionalmente, o valor arrecadado.
--  6. Origem da doação: tipo + nome do doador em texto (cadastro de parceiros vem na Sprint 7).
--  7. Alerta de vencimento configurável (padrão 30 dias).
--  8. Ajuste de saldo na conferência física só por coordenação/administrativo, com justificativa.
--  9. Descarte exige motivo.
-- 10. Itens sem validade seguem o mesmo fluxo, sem data.
-- Nenhuma movimentação é alterada ou apagada: correções são feitas por ajuste justificado.
-- As categorias, itens e destinos criados aqui são DADOS DE TESTE / ponto de partida; o Instituto ajusta pela tela.

-- 1. Permissões -------------------------------------------------------------------------------------
create or replace function public.pode_usar_estoque()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select public.papel_atual()) in ('admin', 'administrativo', 'recepcao'), false); $$;

create or replace function public.pode_gerir_estoque()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select public.papel_atual()) in ('admin', 'administrativo'), false); $$;

revoke all on function public.pode_usar_estoque() from public;
revoke all on function public.pode_gerir_estoque() from public;
grant execute on function public.pode_usar_estoque() to authenticated;
grant execute on function public.pode_gerir_estoque() to authenticated;

-- 2. Tabelas -----------------------------------------------------------------------------------------
create table if not exists public.estoque_categorias (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists estoque_categorias_nome_idx on public.estoque_categorias (lower(trim(nome)));

create table if not exists public.estoque_itens (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 120),
  categoria_id uuid not null references public.estoque_categorias (id) on delete restrict,
  unidade text not null check (unidade in ('unidade', 'kg', 'g', 'litro', 'ml', 'pacote', 'caixa', 'fardo', 'lata', 'par', 'peça')),
  perecivel boolean not null default false,
  estoque_minimo numeric(12,3) check (estoque_minimo is null or estoque_minimo >= 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists estoque_itens_nome_idx on public.estoque_itens (lower(trim(nome)));

create table if not exists public.estoque_destinos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  tipo text not null check (tipo in ('consumo_interno', 'familia', 'bazar', 'descarte', 'outro')),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create unique index if not exists estoque_destinos_nome_idx on public.estoque_destinos (lower(trim(nome)));

create table if not exists public.estoque_config (
  id smallint primary key default 1 check (id = 1),
  dias_alerta integer not null default 30 check (dias_alerta between 1 and 365)
);
insert into public.estoque_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.estoque_lotes (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.estoque_itens (id) on delete restrict,
  validade date,
  criado_em timestamptz not null default now()
);
create index if not exists estoque_lotes_item_idx on public.estoque_lotes (item_id, validade);

create table if not exists public.estoque_movimentos (
  id uuid primary key default gen_random_uuid(),
  lote_id uuid not null references public.estoque_lotes (id) on delete restrict,
  item_id uuid not null references public.estoque_itens (id) on delete restrict,
  tipo text not null check (tipo in ('entrada', 'saida', 'ajuste')),
  quantidade numeric(12,3) not null check (quantidade <> 0),
  data date not null,
  origem_tipo text check (origem_tipo in ('pessoa', 'empresa', 'campanha', 'compra', 'outro')),
  doador text,
  destino_id uuid references public.estoque_destinos (id) on delete restrict,
  pessoa_atendida_id uuid references public.pessoas_atendidas (id) on delete restrict,
  valor numeric(12,2) check (valor is null or valor >= 0),
  motivo text,
  observacao text,
  registrado_por uuid not null default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  check (tipo <> 'entrada' or quantidade > 0),
  check (tipo <> 'saida' or (quantidade < 0 and destino_id is not null)),
  check (tipo <> 'ajuste' or nullif(trim(motivo), '') is not null)
);
create index if not exists estoque_movimentos_lote_idx on public.estoque_movimentos (lote_id);
create index if not exists estoque_movimentos_data_idx on public.estoque_movimentos (data desc);
create index if not exists estoque_movimentos_pessoa_idx on public.estoque_movimentos (pessoa_atendida_id);

-- 3. Dados iniciais (ponto de partida, o Instituto ajusta) ---------------------------------------------
insert into public.estoque_categorias (nome) values
  ('Alimentos'), ('Higiene pessoal'), ('Limpeza'), ('Roupas e calçados'), ('Materiais e utensílios')
on conflict do nothing;
insert into public.estoque_destinos (nome, tipo) values
  ('Consumo interno', 'consumo_interno'), ('Doação a família', 'familia'),
  ('Bazar / venda', 'bazar'), ('Descarte', 'descarte')
on conflict do nothing;

-- 4. Regras de acesso ------------------------------------------------------------------------------------
alter table public.estoque_categorias enable row level security;
alter table public.estoque_itens enable row level security;
alter table public.estoque_destinos enable row level security;
alter table public.estoque_config enable row level security;
alter table public.estoque_lotes enable row level security;
alter table public.estoque_movimentos enable row level security;

do $$
declare t text;
begin
  foreach t in array array['estoque_categorias', 'estoque_itens', 'estoque_destinos', 'estoque_config', 'estoque_lotes', 'estoque_movimentos'] loop
    execute format('drop policy if exists "estoque leitura" on public.%I', t);
    execute format('create policy "estoque leitura" on public.%I for select to authenticated using ((select public.pode_usar_estoque()))', t);
  end loop;
  foreach t in array array['estoque_categorias', 'estoque_itens', 'estoque_destinos', 'estoque_config'] loop
    execute format('drop policy if exists "estoque gestao cria" on public.%I', t);
    execute format('create policy "estoque gestao cria" on public.%I for insert to authenticated with check ((select public.pode_gerir_estoque()))', t);
    execute format('drop policy if exists "estoque gestao altera" on public.%I', t);
    execute format('create policy "estoque gestao altera" on public.%I for update to authenticated using ((select public.pode_gerir_estoque())) with check ((select public.pode_gerir_estoque()))', t);
  end loop;
end $$;

-- Lotes e movimentações só por funções (nunca direto, nunca alteração nem exclusão).
revoke all on public.estoque_categorias, public.estoque_itens, public.estoque_destinos, public.estoque_config,
  public.estoque_lotes, public.estoque_movimentos from anon, authenticated;
grant select on public.estoque_categorias, public.estoque_itens, public.estoque_destinos, public.estoque_config,
  public.estoque_lotes, public.estoque_movimentos to authenticated;
grant insert, update on public.estoque_categorias, public.estoque_itens, public.estoque_destinos, public.estoque_config to authenticated;

-- 5. Cadastros gerenciáveis (categorias, itens, destinos, alerta) ------------------------------------------
create or replace function public.salvar_estoque_categoria(p_id uuid, p_nome text, p_ativo boolean)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo gerenciam o estoque.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome da categoria.' using errcode = '23514'; end if;
  if p_id is null then insert into public.estoque_categorias (nome, ativo) values (v_nome, coalesce(p_ativo, true)) returning id into v_id;
  else update public.estoque_categorias set nome = v_nome, ativo = coalesce(p_ativo, ativo) where id = p_id returning id into v_id; end if;
  if v_id is null then raise exception 'Categoria não encontrada.' using errcode = 'P0002'; end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe uma categoria com este nome.' using errcode = '23505';
end;
$$;

create or replace function public.salvar_estoque_item(p_id uuid, p_nome text, p_categoria uuid, p_unidade text, p_perecivel boolean, p_minimo numeric, p_ativo boolean)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo gerenciam o estoque.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do item.' using errcode = '23514'; end if;
  if p_categoria is null then raise exception 'Escolha a categoria.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.estoque_itens (nome, categoria_id, unidade, perecivel, estoque_minimo, ativo)
    values (v_nome, p_categoria, p_unidade, coalesce(p_perecivel, false), p_minimo, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.estoque_itens set nome = v_nome, categoria_id = p_categoria, unidade = p_unidade, perecivel = coalesce(p_perecivel, perecivel),
      estoque_minimo = p_minimo, ativo = coalesce(p_ativo, ativo)
    where id = p_id returning id into v_id;
  end if;
  if v_id is null then raise exception 'Item não encontrado.' using errcode = 'P0002'; end if;
  return v_id;
exception
  when unique_violation then raise exception 'Já existe um item com este nome.' using errcode = '23505';
  when check_violation then raise exception 'Verifique a unidade e o estoque mínimo.' using errcode = '23514';
end;
$$;

create or replace function public.salvar_estoque_destino(p_id uuid, p_nome text, p_tipo text, p_ativo boolean)
returns uuid language plpgsql security invoker set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo gerenciam o estoque.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do destino.' using errcode = '23514'; end if;
  if p_id is null then insert into public.estoque_destinos (nome, tipo, ativo) values (v_nome, p_tipo, coalesce(p_ativo, true)) returning id into v_id;
  else update public.estoque_destinos set nome = v_nome, tipo = p_tipo, ativo = coalesce(p_ativo, ativo) where id = p_id returning id into v_id; end if;
  if v_id is null then raise exception 'Destino não encontrado.' using errcode = 'P0002'; end if;
  return v_id;
exception
  when unique_violation then raise exception 'Já existe um destino com este nome.' using errcode = '23505';
  when check_violation then raise exception 'Tipo de destino inválido.' using errcode = '23514';
end;
$$;

create or replace function public.definir_alerta_estoque(p_dias integer)
returns void language plpgsql security invoker set search_path = ''
as $$
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo gerenciam o estoque.' using errcode = '42501'; end if;
  if p_dias is null or p_dias < 1 or p_dias > 365 then raise exception 'Informe de 1 a 365 dias.' using errcode = '23514'; end if;
  update public.estoque_config set dias_alerta = p_dias where id = 1;
end;
$$;

-- 6. Saldo -----------------------------------------------------------------------------------------------
create or replace function public.saldo_lote(p_lote uuid)
returns numeric language sql stable security definer set search_path = ''
as $$ select coalesce(sum(quantidade), 0) from public.estoque_movimentos where lote_id = p_lote; $$;
revoke all on function public.saldo_lote(uuid) from public;
grant execute on function public.saldo_lote(uuid) to authenticated;

-- Itens com saldo, lotes com saldo e alertas de validade.
create or replace function public.estoque_saldos()
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_dias integer; v_hoje date := current_date;
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não acessa o estoque.' using errcode = '42501'; end if;
  select dias_alerta into v_dias from public.estoque_config where id = 1;
  return jsonb_build_object(
    'dias_alerta', v_dias,
    'hoje', v_hoje,
    'itens', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'nome', i.nome, 'categoria_id', i.categoria_id, 'categoria', c.nome, 'unidade', i.unidade,
        'perecivel', i.perecivel, 'estoque_minimo', i.estoque_minimo, 'ativo', i.ativo,
        'saldo', coalesce(l.saldo, 0),
        'proxima_validade', l.proxima_validade,
        'vencido', coalesce(l.vencido, 0),
        'a_vencer', coalesce(l.a_vencer, 0),
        'lotes', coalesce(l.lotes, '[]'::jsonb)
      ) order by c.nome, i.nome), '[]'::jsonb)
      from public.estoque_itens i
      join public.estoque_categorias c on c.id = i.categoria_id
      left join lateral (
        select sum(s.saldo) as saldo,
               min(s.validade) filter (where s.validade >= v_hoje) as proxima_validade,
               sum(s.saldo) filter (where s.validade < v_hoje) as vencido,
               sum(s.saldo) filter (where s.validade >= v_hoje and s.validade <= v_hoje + v_dias) as a_vencer,
               jsonb_agg(jsonb_build_object('id', s.id, 'validade', s.validade, 'saldo', s.saldo, 'entrada', s.criado_em)
                         order by s.validade nulls last, s.criado_em) as lotes
        from (
          select lo.id, lo.validade, lo.criado_em, sum(m.quantidade) as saldo
          from public.estoque_lotes lo join public.estoque_movimentos m on m.lote_id = lo.id
          where lo.item_id = i.id
          group by lo.id
          having sum(m.quantidade) <> 0
        ) s
      ) l on true
      where i.ativo or coalesce(l.saldo, 0) <> 0
    )
  );
end;
$$;
revoke all on function public.estoque_saldos() from public;
grant execute on function public.estoque_saldos() to authenticated;

-- 7. Entrada de doação ou compra --------------------------------------------------------------------------
create or replace function public.registrar_entrada_estoque(
  p_item uuid, p_quantidade numeric, p_validade date, p_data date,
  p_origem_tipo text, p_doador text, p_observacao text
)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_item public.estoque_itens%rowtype; v_lote uuid;
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não registra movimentações de estoque.' using errcode = '42501'; end if;
  select * into v_item from public.estoque_itens where id = p_item and ativo;
  if not found then raise exception 'Item não encontrado ou desativado.' using errcode = 'P0002'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Informe uma quantidade maior que zero.' using errcode = '23514'; end if;
  if coalesce(p_data, current_date) > current_date then raise exception 'A data da entrada não pode ser futura.' using errcode = '23514'; end if;
  if v_item.perecivel and p_validade is null then raise exception 'Informe a validade: este item é perecível.' using errcode = '23514'; end if;
  if p_origem_tipo is null then raise exception 'Informe a origem da entrada.' using errcode = '23514'; end if;

  insert into public.estoque_lotes (item_id, validade) values (p_item, case when v_item.perecivel then p_validade end) returning id into v_lote;
  insert into public.estoque_movimentos (lote_id, item_id, tipo, quantidade, data, origem_tipo, doador, observacao)
  values (v_lote, p_item, 'entrada', p_quantidade, coalesce(p_data, current_date), p_origem_tipo,
          nullif(trim(p_doador), ''), nullif(trim(p_observacao), ''));
  return v_lote;
exception when check_violation then raise exception 'Origem inválida.' using errcode = '23514';
end;
$$;

-- 8. Saída: usa primeiro o lote que vence antes (vencidos só saem para descarte) -----------------------------
create or replace function public.registrar_saida_estoque(
  p_item uuid, p_quantidade numeric, p_destino uuid, p_data date, p_lote uuid,
  p_pessoa uuid, p_valor numeric, p_motivo text, p_observacao text
)
returns integer language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_destino public.estoque_destinos%rowtype;
  v_data date := coalesce(p_data, current_date);
  v_restante numeric := p_quantidade;
  v_lote record;
  v_tirar numeric;
  v_n integer := 0;
  v_primeiro boolean := true;
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não registra movimentações de estoque.' using errcode = '42501'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Informe uma quantidade maior que zero.' using errcode = '23514'; end if;
  if v_data > current_date then raise exception 'A data da saída não pode ser futura.' using errcode = '23514'; end if;
  select * into v_destino from public.estoque_destinos where id = p_destino and ativo;
  if not found then raise exception 'Escolha o destino.' using errcode = '23514'; end if;
  if v_destino.tipo = 'descarte' and nullif(trim(coalesce(p_motivo, '')), '') is null then
    raise exception 'Informe o motivo do descarte.' using errcode = '23514';
  end if;
  if p_pessoa is not null and v_destino.tipo <> 'familia' then raise exception 'A pessoa só é informada em doação a família.' using errcode = '23514'; end if;
  if p_valor is not null and v_destino.tipo <> 'bazar' then raise exception 'O valor só é informado em bazar/venda.' using errcode = '23514'; end if;
  if p_pessoa is not null and not exists (select 1 from public.pessoas_atendidas where id = p_pessoa) then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0002';
  end if;

  for v_lote in
    select lo.id, lo.validade, public.saldo_lote(lo.id) as saldo
    from public.estoque_lotes lo
    where lo.item_id = p_item
      and (p_lote is null or lo.id = p_lote)
      and public.saldo_lote(lo.id) > 0
      and (v_destino.tipo = 'descarte' or lo.validade is null or lo.validade >= current_date)
    order by case when v_destino.tipo = 'descarte' and lo.validade < current_date then 0 else 1 end,
             lo.validade nulls last, lo.criado_em
    for update of lo
  loop
    exit when v_restante <= 0;
    v_tirar := least(v_restante, v_lote.saldo);
    insert into public.estoque_movimentos (lote_id, item_id, tipo, quantidade, data, destino_id, pessoa_atendida_id, valor, motivo, observacao)
    values (v_lote.id, p_item, 'saida', -v_tirar, v_data, p_destino, p_pessoa,
            case when v_primeiro then p_valor end, nullif(trim(p_motivo), ''), nullif(trim(p_observacao), ''));
    v_primeiro := false;
    v_restante := v_restante - v_tirar;
    v_n := v_n + 1;
  end loop;

  if v_restante > 0 then
    raise exception 'Saldo insuficiente: faltam % para esta saída%.', trim(to_char(v_restante, 'FM999999990.###')),
      case when v_destino.tipo <> 'descarte' then ' (itens vencidos só saem como descarte)' else '' end
      using errcode = '23514';
  end if;
  return v_n;
end;
$$;

-- 9. Conferência física: ajuste com justificativa (só gestão) -----------------------------------------------
create or replace function public.ajustar_lote_estoque(p_lote uuid, p_contado numeric, p_justificativa text)
returns numeric language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_item uuid; v_saldo numeric; v_dif numeric;
begin
  if not (select public.pode_gerir_estoque()) then raise exception 'Somente a coordenação e o administrativo ajustam o saldo.' using errcode = '42501'; end if;
  if nullif(trim(coalesce(p_justificativa, '')), '') is null then raise exception 'Informe a justificativa do ajuste.' using errcode = '23514'; end if;
  if p_contado is null or p_contado < 0 then raise exception 'Informe a quantidade contada (zero ou mais).' using errcode = '23514'; end if;
  select item_id into v_item from public.estoque_lotes where id = p_lote for update;
  if v_item is null then raise exception 'Lote não encontrado.' using errcode = 'P0002'; end if;
  v_saldo := public.saldo_lote(p_lote);
  v_dif := p_contado - v_saldo;
  if v_dif = 0 then return 0; end if;
  insert into public.estoque_movimentos (lote_id, item_id, tipo, quantidade, data, motivo)
  values (p_lote, v_item, 'ajuste', v_dif, current_date, trim(p_justificativa));
  return v_dif;
end;
$$;

-- 10. Movimentações para consulta e relatório (nome da pessoa só para quem usa o estoque) --------------------
create or replace function public.estoque_movimentacoes(p_de date, p_ate date, p_item uuid, p_tipo text, p_destino uuid, p_pessoa uuid)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não acessa o estoque.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'data', m.data, 'tipo', m.tipo, 'quantidade', m.quantidade,
      'item', i.nome, 'item_id', i.id, 'unidade', i.unidade, 'categoria', c.nome,
      'validade', lo.validade, 'origem_tipo', m.origem_tipo, 'doador', m.doador,
      'destino', d.nome, 'destino_tipo', d.tipo, 'pessoa', p.nome_completo, 'valor', m.valor,
      'motivo', m.motivo, 'observacao', m.observacao,
      'registrado_por', public.nome_profissional(m.registrado_por), 'criado_em', m.criado_em
    ) order by m.data desc, m.criado_em desc), '[]'::jsonb)
    from public.estoque_movimentos m
    join public.estoque_itens i on i.id = m.item_id
    join public.estoque_categorias c on c.id = i.categoria_id
    join public.estoque_lotes lo on lo.id = m.lote_id
    left join public.estoque_destinos d on d.id = m.destino_id
    left join public.pessoas_atendidas p on p.id = m.pessoa_atendida_id
    where (p_de is null or m.data >= p_de)
      and (p_ate is null or m.data <= p_ate)
      and (p_item is null or m.item_id = p_item)
      and (p_tipo is null or m.tipo = p_tipo)
      and (p_destino is null or m.destino_id = p_destino)
      and (p_pessoa is null or m.pessoa_atendida_id = p_pessoa)
  );
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'salvar_estoque_categoria(uuid, text, boolean)',
    'salvar_estoque_item(uuid, text, uuid, text, boolean, numeric, boolean)',
    'salvar_estoque_destino(uuid, text, text, boolean)',
    'definir_alerta_estoque(integer)',
    'registrar_entrada_estoque(uuid, numeric, date, date, text, text, text)',
    'registrar_saida_estoque(uuid, numeric, uuid, date, uuid, uuid, numeric, text, text)',
    'ajustar_lote_estoque(uuid, numeric, text)',
    'estoque_movimentacoes(date, date, uuid, text, uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
