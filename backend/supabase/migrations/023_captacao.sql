-- Sprint 9: captação de recursos (campanhas com meta, período, responsável e situação; painel meta x arrecadado,
-- calculado a partir das receitas do financeiro e das entradas de estoque ligadas à campanha). "A validar com o Instituto."
-- Aplicar no SQL Editor depois da 022. É segura para repetir.
--
-- Decisões:
--  1. Só a coordenação (admin) e o administrativo cadastram campanhas e veem o painel (pode_gerir_financeiro).
--     A recepção só lista as campanhas para escolher na entrada de estoque (campanhas_resumo).
--  2. Nenhuma tabela nova recebe insert, update ou delete direto: toda gravação passa por funções.
--  3. O arrecadado é calculado (nada é copiado): receitas com campanha (os estornos se anulam, porque o estorno
--     copia a campanha) + valor estimado das entradas de estoque com campanha. O valor estimado é opcional,
--     subjetivo e aparece separado das receitas.
--  4. Campanha só em receitas e em entradas de estoque (checks nas tabelas). Aceita campanha ativa ou encerrada
--     (registro atrasado); recusa planejada ou cancelada.
--  5. registrar_entrada_estoque ganha p_campanha e p_valor_estimado (a versão de 8 argumentos é removida). As funções
--     do financeiro mantêm a assinatura jsonb e passam a ler/devolver campanha_id. estoque_movimentacoes e
--     historico_parceiro só acrescentam a campanha (e o valor estimado) na saída.
--  6. campanhas_resumo devolve as campanhas planejadas, ativas e encerradas (a tela desabilita as planejadas), para
--     permitir o registro atrasado numa campanha encerrada, como as funções de gravação aceitam.
--  7. Sigilo: em historico_parceiro o valor estimado só aparece para quem acessa o financeiro.
--  8. Trilha de auditoria (020) em cap_campanhas; pode_ver_auditoria ganha o ramo 'cap_' (financeiro).
-- Nenhuma campanha é criada.

-- 1. Histórico de alterações: mantém os ramos do financeiro (020), parceiros (021) e patrimônio (022) e acrescenta captação.
create or replace function public.pode_ver_auditoria(p_tabela text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when left(coalesce(p_tabela, ''), 4) = 'fin_' then (select public.pode_gerir_financeiro())
    when left(coalesce(p_tabela, ''), 4) = 'parc' then (select public.pode_gerir_parceiros())
    when left(coalesce(p_tabela, ''), 4) = 'pat_' then (select public.pode_gerir_patrimonio())
    when left(coalesce(p_tabela, ''), 4) = 'cap_' then (select public.pode_gerir_financeiro())
    else false
  end, false);
$$;
revoke all on function public.pode_ver_auditoria(text) from public;
grant execute on function public.pode_ver_auditoria(text) to authenticated;

-- 2. Tabela de campanhas ---------------------------------------------------------------------------------------
create table if not exists public.cap_campanhas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 120),
  descricao text,
  meta numeric(14,2) not null check (meta > 0),
  inicio date not null,
  fim date not null,
  responsavel text,
  situacao text not null default 'ativa' check (situacao in ('planejada', 'ativa', 'encerrada', 'cancelada')),
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz,
  check (fim >= inicio)
);
create unique index if not exists cap_campanhas_nome_idx on public.cap_campanhas (lower(trim(nome)));
create index if not exists cap_campanhas_situacao_idx on public.cap_campanhas (situacao);

alter table public.cap_campanhas enable row level security;
drop policy if exists "captacao leitura" on public.cap_campanhas;
create policy "captacao leitura" on public.cap_campanhas for select to authenticated using ((select public.pode_gerir_financeiro()));
revoke all on public.cap_campanhas from anon, authenticated;
grant select on public.cap_campanhas to authenticated;

drop trigger if exists auditoria_cap_campanhas on public.cap_campanhas;
create trigger auditoria_cap_campanhas after insert or update on public.cap_campanhas for each row execute function public.registrar_auditoria();

-- 3. Ligação com o financeiro e o estoque -----------------------------------------------------------------------
alter table public.fin_lancamentos add column if not exists campanha_id uuid references public.cap_campanhas (id) on delete restrict;
alter table public.fin_lancamentos drop constraint if exists fin_lanc_campanha_receita;
alter table public.fin_lancamentos add constraint fin_lanc_campanha_receita check (campanha_id is null or tipo = 'receita');
create index if not exists fin_lancamentos_campanha_idx on public.fin_lancamentos (campanha_id) where campanha_id is not null;

alter table public.estoque_movimentos add column if not exists campanha_id uuid references public.cap_campanhas (id) on delete restrict;
alter table public.estoque_movimentos drop constraint if exists estoque_mov_campanha_entrada;
alter table public.estoque_movimentos add constraint estoque_mov_campanha_entrada check (campanha_id is null or tipo = 'entrada');
create index if not exists estoque_movimentos_campanha_idx on public.estoque_movimentos (campanha_id) where campanha_id is not null;

alter table public.estoque_movimentos add column if not exists valor_estimado numeric(12,2);
alter table public.estoque_movimentos drop constraint if exists estoque_mov_valor_estimado;
alter table public.estoque_movimentos add constraint estoque_mov_valor_estimado
  check (valor_estimado is null or (valor_estimado >= 0 and tipo = 'entrada'));

-- 4. Cadastro de campanhas ----------------------------------------------------------------------------------------
-- p_dados: {id, nome, descricao, meta, inicio, fim, responsavel, situacao}
create or replace function public.salvar_campanha(p_dados jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_d jsonb := coalesce(p_dados, '{}'::jsonb);
  v_id uuid := nullif(v_d ->> 'id', '')::uuid;
  v_nome text := trim(coalesce(v_d ->> 'nome', ''));
  v_meta numeric := round(nullif(v_d ->> 'meta', '')::numeric, 2);
  v_inicio date := nullif(v_d ->> 'inicio', '')::date;
  v_fim date := nullif(v_d ->> 'fim', '')::date;
  v_situacao text := coalesce(nullif(v_d ->> 'situacao', ''), 'ativa');
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Somente a coordenação e o administrativo cadastram campanhas.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome da campanha.' using errcode = '23514'; end if;
  if length(v_nome) > 120 then raise exception 'O nome da campanha pode ter até 120 caracteres.' using errcode = '23514'; end if;
  if v_meta is null or v_meta <= 0 then raise exception 'A meta deve ser maior que zero.' using errcode = '23514'; end if;
  if v_meta >= 1000000000000 then raise exception 'A meta é grande demais.' using errcode = '23514'; end if;
  if v_inicio is null or v_fim is null then raise exception 'Informe o início e o fim.' using errcode = '23514'; end if;
  if v_fim < v_inicio then raise exception 'O fim não pode ser antes do início.' using errcode = '23514'; end if;
  if v_situacao not in ('planejada', 'ativa', 'encerrada', 'cancelada') then raise exception 'Situação inválida.' using errcode = '23514'; end if;
  if exists (select 1 from public.cap_campanhas where lower(trim(nome)) = lower(v_nome) and id is distinct from v_id) then
    raise exception 'Já existe uma campanha com este nome.' using errcode = '23505';
  end if;

  if v_id is null then
    insert into public.cap_campanhas (nome, descricao, meta, inicio, fim, responsavel, situacao)
    values (v_nome, nullif(trim(v_d ->> 'descricao'), ''), v_meta, v_inicio, v_fim, nullif(trim(v_d ->> 'responsavel'), ''), v_situacao)
    returning id into v_id;
  else
    update public.cap_campanhas set nome = v_nome, descricao = nullif(trim(v_d ->> 'descricao'), ''), meta = v_meta, inicio = v_inicio, fim = v_fim,
      responsavel = nullif(trim(v_d ->> 'responsavel'), ''), situacao = v_situacao, atualizado_por = auth.uid(), atualizado_em = now()
    where id = v_id returning id into v_id;
    if v_id is null then raise exception 'Campanha não encontrada.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end;
$$;

-- 5. Consultas --------------------------------------------------------------------------------------------------
-- Campanhas para os seletores (entrada de estoque e receita). Canceladas ficam de fora.
create or replace function public.campanhas_resumo()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (coalesce((select public.pode_usar_estoque()), false) or coalesce((select public.pode_gerir_financeiro()), false)) then
    raise exception 'Seu perfil não consulta campanhas.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'situacao', c.situacao, 'inicio', c.inicio, 'fim', c.fim)
      order by case c.situacao when 'ativa' then 0 when 'planejada' then 1 else 2 end, c.fim desc, lower(c.nome), c.id), '[]'::jsonb)
    from public.cap_campanhas c
    where c.situacao in ('planejada', 'ativa', 'encerrada')
  );
end;
$$;

-- Painel meta x arrecadado. p_filtros: {situacao} (vazio = todas).
create or replace function public.captacao_painel(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_f jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_situacao text := nullif(v_f ->> 'situacao', '');
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa a captação de recursos.' using errcode = '42501'; end if;
  if v_situacao is not null and v_situacao not in ('planejada', 'ativa', 'encerrada', 'cancelada') then
    raise exception 'Situação inválida.' using errcode = '23514';
  end if;
  return (
    with camp as (
      select c.* from public.cap_campanhas c where v_situacao is null or c.situacao = v_situacao
    ), fontes as (
      -- Receitas (inclusive os estornos, que têm valor negativo e a mesma campanha): contam como doação só as não estornadas.
      select l.campanha_id, l.parceiro_id, l.valor as receita, 0::numeric as item,
             case when l.estorno_de is null and not exists (select 1 from public.fin_lancamentos e where e.estorno_de = l.id) then 1 else 0 end as conta
      from public.fin_lancamentos l join camp on camp.id = l.campanha_id
      union all
      select m.campanha_id, m.parceiro_id, 0::numeric, coalesce(m.valor_estimado, 0), 1
      from public.estoque_movimentos m join camp on camp.id = m.campanha_id
      where m.tipo = 'entrada'
    ), somas as (
      select f.campanha_id, sum(f.receita) as receitas, sum(f.item) as itens, sum(f.conta) as qtd
      from fontes f group by f.campanha_id
    ), por_parceiro as (
      select f.campanha_id, f.parceiro_id, sum(f.receita) as receitas, sum(f.item) as itens, sum(f.conta) as qtd
      from fontes f where f.parceiro_id is not null group by f.campanha_id, f.parceiro_id
      having sum(f.conta) > 0
    ), linhas as (
      select c.*, coalesce(s.receitas, 0) as receitas, coalesce(s.itens, 0) as itens, coalesce(s.qtd, 0) as qtd
      from camp c left join somas s on s.campanha_id = c.id
    )
    select jsonb_build_object(
      'hoje', current_date,
      'campanhas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'nome', l.nome, 'descricao', l.descricao, 'meta', l.meta, 'inicio', l.inicio, 'fim', l.fim,
        'responsavel', l.responsavel, 'situacao', l.situacao,
        'receitas', l.receitas, 'itens_estimado', l.itens, 'arrecadado', l.receitas + l.itens,
        'percentual', round((l.receitas + l.itens) / l.meta * 100, 1),
        'dias_restantes', case when l.fim >= current_date then l.fim - current_date end,
        'qtd_doacoes', l.qtd,
        'doadores', (select coalesce(jsonb_agg(jsonb_build_object('parceiro_id', pp.parceiro_id, 'parceiro', pa.nome,
                        'receitas', pp.receitas, 'itens_estimado', pp.itens, 'qtd', pp.qtd)
                        order by pp.receitas + pp.itens desc, lower(pa.nome)), '[]'::jsonb)
                     from por_parceiro pp join public.parceiros pa on pa.id = pp.parceiro_id where pp.campanha_id = l.id),
        'sem_parceiro', (select jsonb_build_object('qtd', coalesce(sum(f.conta), 0), 'valor', coalesce(sum(f.receita + f.item), 0))
                         from fontes f where f.campanha_id = l.id and f.parceiro_id is null)
      ) order by case l.situacao when 'ativa' then 0 when 'planejada' then 1 when 'encerrada' then 2 else 3 end, l.fim desc, lower(l.nome), l.id)
      from linhas l), '[]'::jsonb),
      'totais', jsonb_build_object(
        'meta', (select coalesce(sum(l.meta), 0) from linhas l),
        'receitas', (select coalesce(sum(l.receitas), 0) from linhas l),
        'itens_estimado', (select coalesce(sum(l.itens), 0) from linhas l),
        'arrecadado', (select coalesce(sum(l.receitas + l.itens), 0) from linhas l),
        'campanhas', (select count(*) from linhas l))
    )
  );
end;
$$;

-- Detalhe da campanha: dados, receitas e entradas de estoque ligadas.
create or replace function public.campanha_detalhe(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_campanha jsonb;
begin
  if not (select public.pode_gerir_financeiro()) then raise exception 'Seu perfil não acessa a captação de recursos.' using errcode = '42501'; end if;
  select to_jsonb(c) || jsonb_build_object('criado_por_nome', public.nome_profissional(c.criado_por)) into v_campanha
  from public.cap_campanhas c where c.id = p_id;
  if v_campanha is null then raise exception 'Campanha não encontrada.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'campanha', v_campanha,
    'receitas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'data', l.data, 'numero', l.numero, 'descricao', l.descricao, 'valor', l.valor,
                   'parceiro_id', l.parceiro_id, 'parceiro', pa.nome, 'origem', l.origem, 'estorno_de_numero', o.numero,
                   'estornado', exists (select 1 from public.fin_lancamentos e where e.estorno_de = l.id)) order by l.data desc, l.numero desc), '[]'::jsonb)
                 from public.fin_lancamentos l
                 left join public.parceiros pa on pa.id = l.parceiro_id
                 left join public.fin_lancamentos o on o.id = l.estorno_de
                 where l.campanha_id = p_id),
    'entradas', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'data', m.data, 'item', i.nome, 'quantidade', m.quantidade, 'unidade', i.unidade,
                   'valor_estimado', m.valor_estimado, 'parceiro_id', m.parceiro_id, 'parceiro', pa.nome, 'doador', m.doador,
                   'registrado_por', public.nome_profissional(m.registrado_por)) order by m.data desc, m.criado_em desc), '[]'::jsonb)
                 from public.estoque_movimentos m
                 join public.estoque_itens i on i.id = m.item_id
                 left join public.parceiros pa on pa.id = m.parceiro_id
                 where m.campanha_id = p_id and m.tipo = 'entrada')
  );
end;
$$;

-- 6. Estoque: entrada com campanha e valor estimado ---------------------------------------------------------------
-- A assinatura muda: a versão de 8 argumentos (021) é removida para não haver duas versões convivendo.
drop function if exists public.registrar_entrada_estoque(uuid, numeric, date, date, text, text, text, uuid);
create or replace function public.registrar_entrada_estoque(
  p_item uuid, p_quantidade numeric, p_validade date, p_data date,
  p_origem_tipo text, p_doador text, p_observacao text, p_parceiro uuid default null,
  p_campanha uuid default null, p_valor_estimado numeric default null
)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_item public.estoque_itens%rowtype; v_lote uuid; v_situacao text;
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não registra movimentações de estoque.' using errcode = '42501'; end if;
  select * into v_item from public.estoque_itens where id = p_item and ativo;
  if not found then raise exception 'Item não encontrado ou desativado.' using errcode = 'P0002'; end if;
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Informe uma quantidade maior que zero.' using errcode = '23514'; end if;
  if coalesce(p_data, current_date) > current_date then raise exception 'A data da entrada não pode ser futura.' using errcode = '23514'; end if;
  if v_item.perecivel and p_validade is null then raise exception 'Informe a validade: este item é perecível.' using errcode = '23514'; end if;
  if p_origem_tipo is null or p_origem_tipo not in ('pessoa', 'empresa', 'campanha', 'compra', 'outro') then
    raise exception 'Informe a origem da entrada.' using errcode = '23514';
  end if;
  if p_parceiro is not null and not exists (select 1 from public.parceiros where id = p_parceiro and ativo) then
    raise exception 'Parceiro não encontrado ou desativado.' using errcode = '23514';
  end if;
  if p_campanha is not null then
    select situacao into v_situacao from public.cap_campanhas where id = p_campanha;
    if v_situacao is null then raise exception 'Campanha não encontrada.' using errcode = 'P0002'; end if;
    if v_situacao not in ('ativa', 'encerrada') then raise exception 'Esta campanha não recebe doações (planejada ou cancelada).' using errcode = '23514'; end if;
  end if;
  if p_valor_estimado is not null and p_valor_estimado < 0 then raise exception 'O valor estimado não pode ser negativo.' using errcode = '23514'; end if;
  if p_valor_estimado is not null and p_valor_estimado >= 10000000000 then raise exception 'O valor estimado é grande demais.' using errcode = '23514'; end if;

  insert into public.estoque_lotes (item_id, validade) values (p_item, case when v_item.perecivel then p_validade end) returning id into v_lote;
  insert into public.estoque_movimentos (lote_id, item_id, tipo, quantidade, data, origem_tipo, doador, observacao, parceiro_id, campanha_id, valor_estimado)
  values (v_lote, p_item, 'entrada', p_quantidade, coalesce(p_data, current_date), p_origem_tipo,
          nullif(trim(p_doador), ''), nullif(trim(p_observacao), ''), p_parceiro, p_campanha, round(p_valor_estimado, 2));
  return v_lote;
end;
$$;

-- Mesma assinatura da 021; a saída ganha campanha e valor estimado.
create or replace function public.estoque_movimentacoes(p_de date, p_ate date, p_item uuid, p_tipo text, p_destino uuid, p_pessoa uuid, p_parceiro uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
begin
  if not (select public.pode_usar_estoque()) then raise exception 'Seu perfil não acessa o estoque.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', m.id, 'data', m.data, 'tipo', m.tipo, 'quantidade', m.quantidade,
      'item', i.nome, 'item_id', i.id, 'unidade', i.unidade, 'categoria', c.nome,
      'validade', lo.validade, 'origem_tipo', m.origem_tipo, 'doador', m.doador,
      'parceiro_id', m.parceiro_id, 'parceiro', pa.nome,
      'campanha_id', m.campanha_id, 'campanha', cp.nome, 'valor_estimado', m.valor_estimado,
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
    left join public.parceiros pa on pa.id = m.parceiro_id
    left join public.cap_campanhas cp on cp.id = m.campanha_id
    where (p_de is null or m.data >= p_de)
      and (p_ate is null or m.data <= p_ate)
      and (p_item is null or m.item_id = p_item)
      and (p_tipo is null or m.tipo = p_tipo)
      and (p_destino is null or m.destino_id = p_destino)
      and (p_pessoa is null or m.pessoa_atendida_id = p_pessoa)
      and (p_parceiro is null or m.parceiro_id = p_parceiro)
  );
end;
$$;

-- Doações do parceiro (021) com a campanha; o valor estimado só para quem acessa o financeiro.
create or replace function public.historico_parceiro(p_parceiro uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_fin boolean := coalesce((select public.pode_gerir_financeiro()), false);
begin
  if not (select public.pode_ver_parceiros()) then raise exception 'Seu perfil não acessa os parceiros.' using errcode = '42501'; end if;
  if not exists (select 1 from public.parceiros where id = p_parceiro) then raise exception 'Parceiro não encontrado.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'entradas', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'data', m.data, 'item', i.nome, 'quantidade', m.quantidade,
                   'unidade', i.unidade, 'observacao', m.observacao, 'campanha', cp.nome,
                   'valor_estimado', case when v_fin then m.valor_estimado end) order by m.data desc, m.criado_em desc), '[]'::jsonb)
                 from public.estoque_movimentos m join public.estoque_itens i on i.id = m.item_id
                 left join public.cap_campanhas cp on cp.id = m.campanha_id
                 where m.parceiro_id = p_parceiro and m.tipo = 'entrada'
                   and (p_de is null or m.data >= p_de) and (p_ate is null or m.data <= p_ate)),
    'receitas', case when v_fin then (
                  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'data', l.data, 'numero', l.numero, 'descricao', l.descricao, 'valor', l.valor,
                    'projeto', (select string_agg(p.nome, ', ' order by p.nome) from public.fin_rateios r join public.fin_projetos p on p.id = r.projeto_id where r.lancamento_id = l.id),
                    'origem', l.origem, 'campanha', cp.nome,
                    'estornado', exists (select 1 from public.fin_lancamentos e where e.estorno_de = l.id)) order by l.data desc, l.numero desc), '[]'::jsonb)
                  from public.fin_lancamentos l
                  left join public.cap_campanhas cp on cp.id = l.campanha_id
                  where l.parceiro_id = p_parceiro and l.tipo = 'receita'
                    and (p_de is null or l.data >= p_de) and (p_ate is null or l.data <= p_ate)) end,
    'totais', jsonb_build_object(
      'entradas', (select count(*) from public.estoque_movimentos m where m.parceiro_id = p_parceiro and m.tipo = 'entrada'
                     and (p_de is null or m.data >= p_de) and (p_ate is null or m.data <= p_ate)),
      'receitas_liquidas', case when v_fin then (select coalesce(sum(l.valor), 0) from public.fin_lancamentos l
                     where l.parceiro_id = p_parceiro and l.tipo = 'receita'
                       and (p_de is null or l.data >= p_de) and (p_ate is null or l.data <= p_ate)) end)
  );
end;
$$;

-- 7. Financeiro: receita com campanha, estorno copiando a campanha e lista com a campanha ----------------------------
-- p_lancamento: {tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, modo, parceiro_id, campanha_id}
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
  v_parceiro uuid := nullif(p_lancamento ->> 'parceiro_id', '')::uuid;
  v_campanha uuid := nullif(p_lancamento ->> 'campanha_id', '')::uuid;
  v_campanha_situacao text;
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
  if v_parceiro is not null and v_tipo <> 'receita' then raise exception 'O parceiro só é informado em receitas.' using errcode = '23514'; end if;
  if v_parceiro is not null and not exists (select 1 from public.parceiros where id = v_parceiro and ativo) then
    raise exception 'Parceiro não encontrado ou desativado.' using errcode = '23514';
  end if;
  if v_campanha is not null and v_tipo <> 'receita' then raise exception 'A campanha só é informada em receitas.' using errcode = '23514'; end if;
  if v_campanha is not null then
    select situacao into v_campanha_situacao from public.cap_campanhas where id = v_campanha;
    if v_campanha_situacao is null then raise exception 'Campanha não encontrada.' using errcode = 'P0002'; end if;
    if v_campanha_situacao not in ('ativa', 'encerrada') then raise exception 'Esta campanha não recebe doações (planejada ou cancelada).' using errcode = '23514'; end if;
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

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, origem, parceiro_id, campanha_id)
  values (v_tipo, v_data, v_descricao, v_valor, v_categoria, v_conta,
          nullif(trim(p_lancamento ->> 'documento'), ''), nullif(trim(p_lancamento ->> 'observacao'), ''), 'manual', v_parceiro, v_campanha)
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

-- Estorno: o lançamento inverso leva o mesmo parceiro e a mesma campanha (o arrecadado volta ao anterior).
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

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, origem, estorno_de, motivo_estorno, parceiro_id, campanha_id)
  values (v_original.tipo, current_date, left('Estorno: ' || v_original.descricao, 200), -v_original.valor, v_original.categoria_id,
          v_original.conta_id, v_original.documento, null, 'estorno', v_original.id, trim(p_motivo), v_original.parceiro_id, v_original.campanha_id)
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

-- Lista de lançamentos. p_filtros: {de, ate, tipo, projeto_id, centro_custo_id, categoria_id, conta_id, parceiro_id, campanha_id, busca, incluir_estornos}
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
  v_parceiro uuid := nullif(v_f ->> 'parceiro_id', '')::uuid;
  v_campanha uuid := nullif(v_f ->> 'campanha_id', '')::uuid;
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
        and (v_parceiro is null or l.parceiro_id = v_parceiro)
        and (v_campanha is null or l.campanha_id = v_campanha)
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
        'parceiro_id', l.parceiro_id, 'parceiro', pa.nome,
        'campanha_id', l.campanha_id, 'campanha', cp.nome,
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
      left join public.parceiros pa on pa.id = l.parceiro_id
      left join public.cap_campanhas cp on cp.id = l.campanha_id
      left join public.fin_lancamentos o on o.id = l.estorno_de
      left join public.fin_lancamentos e on e.estorno_de = l.id), '[]'::jsonb)
    )
  );
end;
$$;

-- 8. Permissões das funções ----------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'salvar_campanha(jsonb)',
    'campanhas_resumo()',
    'captacao_painel(jsonb)',
    'campanha_detalhe(uuid)',
    'registrar_entrada_estoque(uuid, numeric, date, date, text, text, text, uuid, uuid, numeric)',
    'estoque_movimentacoes(date, date, uuid, text, uuid, uuid, uuid)',
    'historico_parceiro(uuid, date, date)',
    'registrar_fin_lancamento(jsonb, jsonb)',
    'estornar_fin_lancamento(uuid, text)',
    'fin_lancamentos_lista(jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
