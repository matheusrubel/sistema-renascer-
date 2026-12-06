-- Sprint 7: doadores, parceiros e prospecção (cadastro de parceiros com contatos e épocas de doação,
-- interações de prospecção, acompanhamento de próximos contatos e histórico de doações recebidas).
-- Aplicar no SQL Editor depois da 020. É segura para repetir.
--
-- Decisões:
--  1. A coordenação (admin) e o administrativo editam parceiros (pode_gerir_parceiros); a recepção só consulta
--     (pode_ver_parceiros). Os demais perfis não acessam.
--  2. Nenhuma tabela de parceiros recebe insert, update ou delete direto: toda gravação passa por funções.
--  3. Contatos nunca são apagados: o contato que sai do formulário fica desativado. Um único contato principal ativo.
--  4. Interações são imutáveis e guardam a etapa antes e depois; o parceiro guarda a etapa atual e o próximo contato.
--  5. O parceiro é ligado por chave estrangeira às entradas de estoque e às receitas do financeiro. O histórico de
--     doações é uma consulta (nada é copiado). O texto "doador" antigo continua para quem não é cadastrado.
--  6. Sigilo: valores de receitas só aparecem para quem acessa o financeiro (pode_gerir_financeiro). A recepção
--     vê as entradas de estoque, mas nenhum valor financeiro.
--  7. registrar_entrada_estoque e estoque_movimentacoes ganham o parâmetro p_parceiro (as versões antigas são
--     removidas, para não haver duas versões da mesma função). As funções do financeiro mantêm a assinatura jsonb.
--  8. Trilha de auditoria (020) nas tabelas parceiros, parceiro_contatos e parc_epocas.
-- As épocas criadas aqui são DADOS DE TESTE / ponto de partida; o Instituto ajusta pela tela. Nenhum parceiro é criado.

-- 1. Permissões ------------------------------------------------------------------------------------------
create or replace function public.pode_gerir_parceiros()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select public.papel_atual()) in ('admin', 'administrativo'), false); $$;

create or replace function public.pode_ver_parceiros()
returns boolean language sql stable security definer set search_path = ''
as $$ select coalesce((select public.papel_atual()) in ('admin', 'administrativo', 'recepcao'), false); $$;

revoke all on function public.pode_gerir_parceiros() from public;
revoke all on function public.pode_ver_parceiros() from public;
grant execute on function public.pode_gerir_parceiros() to authenticated;
grant execute on function public.pode_ver_parceiros() to authenticated;

-- Histórico de alterações: o ramo de parceiros (parc_epocas, parceiros, parceiro_contatos) entra aqui.
create or replace function public.pode_ver_auditoria(p_tabela text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when left(coalesce(p_tabela, ''), 4) = 'fin_' then (select public.pode_gerir_financeiro())
    when left(coalesce(p_tabela, ''), 4) = 'parc' then (select public.pode_gerir_parceiros())
    else false
  end, false);
$$;
revoke all on function public.pode_ver_auditoria(text) from public;
grant execute on function public.pode_ver_auditoria(text) to authenticated;

-- 2. Tabelas ---------------------------------------------------------------------------------------------
create table if not exists public.parc_epocas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 60),
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists parc_epocas_nome_idx on public.parc_epocas (lower(trim(nome)));

create table if not exists public.parceiros (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('empresa', 'pessoa', 'orgao_publico', 'outro')),
  nome text not null check (length(trim(nome)) between 2 and 150),
  documento text check (documento is null or documento ~ '^\d{11}$|^\d{14}$'),
  endereco text,
  cidade text,
  tipos_doacao text[] not null default '{}'
    check (tipos_doacao <@ array['alimentos', 'roupas', 'dinheiro', 'servicos', 'outro']::text[]),
  observacoes text,
  ativo boolean not null default true,
  etapa text not null default 'parceiro' check (etapa in ('a_contatar', 'em_contato', 'proposta_enviada', 'parceiro', 'sem_interesse')),
  proximo_contato date,
  responsavel_id uuid references auth.users (id),
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create unique index if not exists parceiros_documento_idx on public.parceiros (documento) where documento is not null;
create index if not exists parceiros_nome_idx on public.parceiros (lower(nome));
create index if not exists parceiros_etapa_idx on public.parceiros (etapa);
create index if not exists parceiros_proximo_contato_idx on public.parceiros (proximo_contato);

create table if not exists public.parceiro_epocas (
  parceiro_id uuid not null references public.parceiros (id) on delete restrict,
  epoca_id uuid not null references public.parc_epocas (id) on delete restrict,
  primary key (parceiro_id, epoca_id)
);
create index if not exists parceiro_epocas_epoca_idx on public.parceiro_epocas (epoca_id);

create table if not exists public.parceiro_contatos (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros (id) on delete restrict,
  nome text not null check (length(trim(nome)) between 2 and 120),
  cargo text,
  telefone text,
  email text check (email is null or email ~ '^[^@\s]+@[^@\s]+$'),
  principal boolean not null default false,
  ativo boolean not null default true,
  criado_por uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now(),
  atualizado_por uuid references auth.users (id),
  atualizado_em timestamptz
);
create index if not exists parceiro_contatos_parceiro_idx on public.parceiro_contatos (parceiro_id);
-- Um único contato principal ativo por parceiro.
create unique index if not exists parceiro_contatos_principal_idx on public.parceiro_contatos (parceiro_id) where principal and ativo;

-- Interações de prospecção: imutáveis.
create table if not exists public.parceiro_interacoes (
  id uuid primary key default gen_random_uuid(),
  parceiro_id uuid not null references public.parceiros (id) on delete restrict,
  data date not null,
  tipo_contato text not null check (tipo_contato in ('telefone', 'email', 'whatsapp', 'visita', 'reuniao', 'evento', 'outro')),
  resumo text not null check (length(trim(resumo)) between 2 and 2000),
  etapa_antes text,
  etapa_depois text,
  proximo_contato date,
  responsavel_id uuid default auth.uid() references auth.users (id),
  criado_em timestamptz not null default now()
);
create index if not exists parceiro_interacoes_parceiro_idx on public.parceiro_interacoes (parceiro_id, data desc);

-- 3. Ligação com o estoque e o financeiro --------------------------------------------------------------------
alter table public.estoque_movimentos add column if not exists parceiro_id uuid references public.parceiros (id) on delete restrict;
alter table public.estoque_movimentos drop constraint if exists estoque_mov_parceiro_entrada;
alter table public.estoque_movimentos add constraint estoque_mov_parceiro_entrada check (parceiro_id is null or tipo = 'entrada');
create index if not exists estoque_movimentos_parceiro_idx on public.estoque_movimentos (parceiro_id) where parceiro_id is not null;

alter table public.fin_lancamentos add column if not exists parceiro_id uuid references public.parceiros (id) on delete restrict;
alter table public.fin_lancamentos drop constraint if exists fin_lanc_parceiro_receita;
alter table public.fin_lancamentos add constraint fin_lanc_parceiro_receita check (parceiro_id is null or tipo = 'receita');
create index if not exists fin_lancamentos_parceiro_idx on public.fin_lancamentos (parceiro_id) where parceiro_id is not null;

-- 4. Dados iniciais (de teste; o Instituto ajusta pela tela) -----------------------------------------------------
insert into public.parc_epocas (nome) values ('Páscoa'), ('Dia das Crianças'), ('Natal'), ('Volta às aulas'), ('Outra')
on conflict do nothing;

-- 5. Auditoria dos cadastros de parceiros ------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['parc_epocas', 'parceiros', 'parceiro_contatos'] loop
    execute format('drop trigger if exists auditoria_%s on public.%I', t, t);
    execute format('create trigger auditoria_%s after insert or update on public.%I for each row execute function public.registrar_auditoria()', t, t);
  end loop;
end $$;

-- 6. Regras de acesso: só leitura para quem vê parceiros; nenhuma escrita direta ---------------------------------
do $$
declare t text;
begin
  foreach t in array array['parc_epocas', 'parceiros', 'parceiro_epocas', 'parceiro_contatos', 'parceiro_interacoes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "parceiros leitura" on public.%I', t);
    execute format('create policy "parceiros leitura" on public.%I for select to authenticated using ((select public.pode_ver_parceiros()))', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- 7. Cadastros: épocas e parceiros ---------------------------------------------------------------------------------
create or replace function public.salvar_parc_epoca(p_id uuid, p_nome text, p_ativo boolean)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_nome text := trim(coalesce(p_nome, ''));
begin
  if not (select public.pode_gerir_parceiros()) then raise exception 'Somente a coordenação e o administrativo editam parceiros.' using errcode = '42501'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome da época.' using errcode = '23514'; end if;
  if length(v_nome) > 60 then raise exception 'O nome da época pode ter até 60 caracteres.' using errcode = '23514'; end if;
  if p_id is null then
    insert into public.parc_epocas (nome, ativo) values (v_nome, coalesce(p_ativo, true)) returning id into v_id;
  else
    update public.parc_epocas set nome = v_nome, ativo = coalesce(p_ativo, ativo), atualizado_por = auth.uid(), atualizado_em = now()
    where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Época não encontrada.' using errcode = 'P0002'; end if;
  end if;
  return v_id;
exception when unique_violation then raise exception 'Já existe uma época com este nome.' using errcode = '23505';
end;
$$;

-- p_dados: {id, tipo, nome, documento, endereco, cidade, tipos_doacao[], observacoes, etapa, proximo_contato, responsavel_id, ativo}
-- p_contatos: [{id?, nome, cargo, telefone, email, principal}] (null = não mexe nos contatos)
-- p_epocas: ids das épocas (null = não mexe nas épocas)
create or replace function public.salvar_parceiro(p_dados jsonb, p_contatos jsonb, p_epocas uuid[])
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_d jsonb := coalesce(p_dados, '{}'::jsonb);
  v_id uuid := nullif(v_d ->> 'id', '')::uuid;
  v_tipo text := nullif(v_d ->> 'tipo', '');
  v_nome text := trim(coalesce(v_d ->> 'nome', ''));
  v_documento text := nullif(regexp_replace(coalesce(v_d ->> 'documento', ''), '\D', '', 'g'), '');
  v_tipos text[];
  v_etapa text := coalesce(nullif(v_d ->> 'etapa', ''), 'parceiro');
  v_proximo date := nullif(v_d ->> 'proximo_contato', '')::date;
  v_responsavel uuid := nullif(v_d ->> 'responsavel_id', '')::uuid;
  v_ativo boolean := nullif(v_d ->> 'ativo', '')::boolean;
  v_contatos jsonb := case when jsonb_typeof(p_contatos) = 'array' then p_contatos else null end;
  v_epocas uuid[];
  v_item jsonb;
  v_contato uuid;
  v_ids uuid[];
  v_email text;
begin
  if not (select public.pode_gerir_parceiros()) then raise exception 'Somente a coordenação e o administrativo editam parceiros.' using errcode = '42501'; end if;
  if v_tipo is null or v_tipo not in ('empresa', 'pessoa', 'orgao_publico', 'outro') then raise exception 'Tipo de parceiro inválido.' using errcode = '23514'; end if;
  if length(v_nome) < 2 then raise exception 'Informe o nome do parceiro.' using errcode = '23514'; end if;
  if length(v_nome) > 150 then raise exception 'O nome do parceiro pode ter até 150 caracteres.' using errcode = '23514'; end if;
  if v_documento is not null and v_documento !~ '^\d{11}$|^\d{14}$' then raise exception 'CPF deve ter 11 dígitos e CNPJ 14.' using errcode = '23514'; end if;
  if v_documento is not null and exists (select 1 from public.parceiros where documento = v_documento and id is distinct from v_id) then
    raise exception 'Já existe um parceiro com este CPF/CNPJ.' using errcode = '23505';
  end if;

  select coalesce(array_agg(distinct x), '{}'::text[]) into v_tipos
  from jsonb_array_elements_text(case when jsonb_typeof(v_d -> 'tipos_doacao') = 'array' then v_d -> 'tipos_doacao' else '[]'::jsonb end) as t(x);
  if not (v_tipos <@ array['alimentos', 'roupas', 'dinheiro', 'servicos', 'outro']::text[]) then raise exception 'Tipo de doação inválido.' using errcode = '23514'; end if;
  if v_etapa not in ('a_contatar', 'em_contato', 'proposta_enviada', 'parceiro', 'sem_interesse') then raise exception 'Etapa de prospecção inválida.' using errcode = '23514'; end if;

  if p_epocas is not null then
    select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_epocas from unnest(p_epocas) as t(x) where x is not null;
    if exists (select 1 from unnest(v_epocas) as t(x) where not exists (select 1 from public.parc_epocas e where e.id = x)) then
      raise exception 'Época não encontrada.' using errcode = 'P0002';
    end if;
  end if;

  if v_contatos is not null then
    for v_item in select e from jsonb_array_elements(v_contatos) as t(e) loop
      if length(trim(coalesce(v_item ->> 'nome', ''))) < 2 then raise exception 'Informe o nome de cada contato.' using errcode = '23514'; end if;
      if length(trim(v_item ->> 'nome')) > 120 then raise exception 'O nome do contato pode ter até 120 caracteres.' using errcode = '23514'; end if;
      v_email := nullif(trim(coalesce(v_item ->> 'email', '')), '');
      if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+$' then raise exception 'E-mail do contato inválido.' using errcode = '23514'; end if;
      v_contato := nullif(v_item ->> 'id', '')::uuid;
      if v_contato is not null and (v_id is null or not exists (select 1 from public.parceiro_contatos where id = v_contato and parceiro_id = v_id)) then
        raise exception 'Contato não encontrado.' using errcode = 'P0002';
      end if;
    end loop;
    if (select count(*) from jsonb_array_elements(v_contatos) as t(e) where coalesce(nullif(e ->> 'principal', '')::boolean, false)) > 1 then
      raise exception 'Marque só um contato principal.' using errcode = '23514';
    end if;
  end if;

  if v_id is null then
    insert into public.parceiros (tipo, nome, documento, endereco, cidade, tipos_doacao, observacoes, ativo, etapa, proximo_contato, responsavel_id)
    values (v_tipo, v_nome, v_documento, nullif(trim(v_d ->> 'endereco'), ''), nullif(trim(v_d ->> 'cidade'), ''), v_tipos,
            nullif(trim(v_d ->> 'observacoes'), ''), coalesce(v_ativo, true), v_etapa, v_proximo, coalesce(v_responsavel, auth.uid()))
    returning id into v_id;
  else
    update public.parceiros set tipo = v_tipo, nome = v_nome, documento = v_documento, endereco = nullif(trim(v_d ->> 'endereco'), ''),
      cidade = nullif(trim(v_d ->> 'cidade'), ''), tipos_doacao = v_tipos, observacoes = nullif(trim(v_d ->> 'observacoes'), ''),
      ativo = coalesce(v_ativo, ativo), etapa = v_etapa, proximo_contato = v_proximo,
      responsavel_id = coalesce(v_responsavel, responsavel_id, auth.uid()), atualizado_por = auth.uid(), atualizado_em = now()
    where id = v_id returning id into v_id;
    if v_id is null then raise exception 'Parceiro não encontrado.' using errcode = 'P0002'; end if;
  end if;

  if v_contatos is not null then
    -- Os contatos que saíram do formulário são desativados (nunca apagados).
    select coalesce(array_agg(nullif(e ->> 'id', '')::uuid) filter (where nullif(e ->> 'id', '') is not null), '{}'::uuid[]) into v_ids
    from jsonb_array_elements(v_contatos) as t(e);
    update public.parceiro_contatos set ativo = false, atualizado_por = auth.uid(), atualizado_em = now()
    where parceiro_id = v_id and ativo and id <> all (v_ids);
    -- Primeiro os que deixam de ser principal, depois o principal (o índice único não pode ver dois ao mesmo tempo).
    for v_item in select e from jsonb_array_elements(v_contatos) with ordinality as t(e, o)
                  order by coalesce(nullif(e ->> 'principal', '')::boolean, false), o loop
      v_contato := nullif(v_item ->> 'id', '')::uuid;
      if v_contato is null then
        insert into public.parceiro_contatos (parceiro_id, nome, cargo, telefone, email, principal)
        values (v_id, trim(v_item ->> 'nome'), nullif(trim(v_item ->> 'cargo'), ''), nullif(trim(v_item ->> 'telefone'), ''),
                nullif(trim(v_item ->> 'email'), ''), coalesce(nullif(v_item ->> 'principal', '')::boolean, false));
      else
        update public.parceiro_contatos set nome = trim(v_item ->> 'nome'), cargo = nullif(trim(v_item ->> 'cargo'), ''),
          telefone = nullif(trim(v_item ->> 'telefone'), ''), email = nullif(trim(v_item ->> 'email'), ''),
          principal = coalesce(nullif(v_item ->> 'principal', '')::boolean, false), ativo = true,
          atualizado_por = auth.uid(), atualizado_em = now()
        where id = v_contato;
      end if;
    end loop;
  end if;

  if v_epocas is not null then
    delete from public.parceiro_epocas where parceiro_id = v_id and epoca_id <> all (v_epocas);
    insert into public.parceiro_epocas (parceiro_id, epoca_id) select v_id, x from unnest(v_epocas) as t(x) on conflict do nothing;
  end if;
  return v_id;
end;
$$;

-- 8. Interações de prospecção ----------------------------------------------------------------------------------
create or replace function public.registrar_interacao_parceiro(p_parceiro uuid, p_data date, p_tipo text, p_resumo text, p_etapa text, p_proximo_contato date)
returns uuid language plpgsql security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare v_etapa_atual text; v_etapa text := nullif(trim(coalesce(p_etapa, '')), ''); v_resumo text := trim(coalesce(p_resumo, '')); v_id uuid;
begin
  if not (select public.pode_gerir_parceiros()) then raise exception 'Somente a coordenação e o administrativo editam parceiros.' using errcode = '42501'; end if;
  select etapa into v_etapa_atual from public.parceiros where id = p_parceiro for update;
  if v_etapa_atual is null then raise exception 'Parceiro não encontrado.' using errcode = 'P0002'; end if;
  if p_data is null then raise exception 'Informe a data do contato.' using errcode = '23514'; end if;
  if p_data > current_date then raise exception 'A data não pode ser futura.' using errcode = '23514'; end if;
  if p_tipo is null or p_tipo not in ('telefone', 'email', 'whatsapp', 'visita', 'reuniao', 'evento', 'outro') then raise exception 'Tipo de contato inválido.' using errcode = '23514'; end if;
  if length(v_resumo) < 2 then raise exception 'Escreva o resumo do contato.' using errcode = '23514'; end if;
  if length(v_resumo) > 2000 then raise exception 'O resumo pode ter até 2000 caracteres.' using errcode = '23514'; end if;
  if p_proximo_contato is not null and p_proximo_contato <= p_data then raise exception 'O próximo contato deve ser depois da data da interação.' using errcode = '23514'; end if;
  if v_etapa is not null and v_etapa not in ('a_contatar', 'em_contato', 'proposta_enviada', 'parceiro', 'sem_interesse') then
    raise exception 'Etapa de prospecção inválida.' using errcode = '23514';
  end if;

  insert into public.parceiro_interacoes (parceiro_id, data, tipo_contato, resumo, etapa_antes, etapa_depois, proximo_contato)
  values (p_parceiro, p_data, p_tipo, v_resumo, v_etapa_atual, coalesce(v_etapa, v_etapa_atual), p_proximo_contato)
  returning id into v_id;
  -- Um próximo contato nulo limpa o campo.
  update public.parceiros set etapa = coalesce(v_etapa, etapa), proximo_contato = p_proximo_contato, atualizado_por = auth.uid(), atualizado_em = now()
  where id = p_parceiro;
  return v_id;
end;
$$;

-- 9. Consultas -------------------------------------------------------------------------------------------------
-- p_filtros: {busca, tipo, tipo_doacao, epoca_id, etapa, ativo ('ativos'|'inativos'|'todos'), de, ate}
-- de/ate: parceiros com entrada de estoque (ou receita, para quem acessa o financeiro) no período; a quantidade de
-- entradas e o total de receitas passam a contar só o período. total_receitas é nulo para quem não acessa o financeiro.
create or replace function public.listar_parceiros(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_f jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_busca text := lower(nullif(trim(coalesce(v_f ->> 'busca', '')), ''));
  v_digitos text;
  v_tipo text := nullif(v_f ->> 'tipo', '');
  v_tipo_doacao text := nullif(v_f ->> 'tipo_doacao', '');
  v_epoca uuid := nullif(v_f ->> 'epoca_id', '')::uuid;
  v_etapa text := nullif(v_f ->> 'etapa', '');
  v_ativo text := coalesce(nullif(v_f ->> 'ativo', ''), 'ativos');
  v_de date := nullif(v_f ->> 'de', '')::date;
  v_ate date := nullif(v_f ->> 'ate', '')::date;
  v_fin boolean := coalesce((select public.pode_gerir_financeiro()), false);
begin
  if not (select public.pode_ver_parceiros()) then raise exception 'Seu perfil não acessa os parceiros.' using errcode = '42501'; end if;
  v_digitos := nullif(regexp_replace(coalesce(v_busca, ''), '\D', '', 'g'), '');
  if length(coalesce(v_digitos, '')) < 3 then v_digitos := null; end if;
  return (
    with base as (
      select p.* from public.parceiros p
      where (v_ativo = 'todos' or (v_ativo = 'inativos' and not p.ativo) or (v_ativo <> 'inativos' and p.ativo))
        and (v_tipo is null or p.tipo = v_tipo)
        and (v_tipo_doacao is null or v_tipo_doacao = any (p.tipos_doacao))
        and (v_etapa is null or p.etapa = v_etapa)
        and (v_epoca is null or exists (select 1 from public.parceiro_epocas pe where pe.parceiro_id = p.id and pe.epoca_id = v_epoca))
        and (v_busca is null or position(v_busca in lower(p.nome)) > 0
             or (v_digitos is not null and position(v_digitos in coalesce(p.documento, '')) > 0)
             or exists (select 1 from public.parceiro_contatos c where c.parceiro_id = p.id and c.ativo and position(v_busca in lower(c.nome)) > 0))
        and ((v_de is null and v_ate is null)
             or exists (select 1 from public.estoque_movimentos m where m.parceiro_id = p.id and m.tipo = 'entrada'
                          and (v_de is null or m.data >= v_de) and (v_ate is null or m.data <= v_ate))
             or (v_fin and exists (select 1 from public.fin_lancamentos l where l.parceiro_id = p.id and l.tipo = 'receita' and l.estorno_de is null
                          and (v_de is null or l.data >= v_de) and (v_ate is null or l.data <= v_ate))))
    )
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'nome', b.nome, 'tipo', b.tipo, 'cidade', b.cidade, 'ativo', b.ativo, 'tipos_doacao', to_jsonb(b.tipos_doacao),
      'epocas', (select coalesce(jsonb_agg(e.nome order by e.nome), '[]'::jsonb)
                 from public.parceiro_epocas pe join public.parc_epocas e on e.id = pe.epoca_id where pe.parceiro_id = b.id),
      'etapa', b.etapa, 'proximo_contato', b.proximo_contato,
      'contato_principal', (select jsonb_build_object('nome', c.nome, 'telefone', c.telefone, 'email', c.email)
                            from public.parceiro_contatos c where c.parceiro_id = b.id and c.ativo
                            order by c.principal desc, c.criado_em limit 1),
      'ultima_doacao', greatest(
        (select max(m.data) from public.estoque_movimentos m where m.parceiro_id = b.id and m.tipo = 'entrada'),
        case when v_fin then (select max(l.data) from public.fin_lancamentos l where l.parceiro_id = b.id and l.tipo = 'receita' and l.estorno_de is null
                                and not exists (select 1 from public.fin_lancamentos e where e.estorno_de = l.id)) end),
      'qtd_entradas', (select count(*) from public.estoque_movimentos m where m.parceiro_id = b.id and m.tipo = 'entrada'
                         and (v_de is null or m.data >= v_de) and (v_ate is null or m.data <= v_ate)),
      'total_receitas', case when v_fin then (select coalesce(sum(l.valor), 0) from public.fin_lancamentos l where l.parceiro_id = b.id and l.tipo = 'receita'
                         and (v_de is null or l.data >= v_de) and (v_ate is null or l.data <= v_ate)) end
    ) order by lower(b.nome), b.id), '[]'::jsonb)
    from base b
  );
end;
$$;

-- Dados do parceiro, contatos ativos, épocas e interações.
create or replace function public.parceiro_detalhe(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_parceiro jsonb;
begin
  if not (select public.pode_ver_parceiros()) then raise exception 'Seu perfil não acessa os parceiros.' using errcode = '42501'; end if;
  select to_jsonb(p) || jsonb_build_object('responsavel', public.nome_profissional(p.responsavel_id)) into v_parceiro
  from public.parceiros p where p.id = p_id;
  if v_parceiro is null then raise exception 'Parceiro não encontrado.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'parceiro', v_parceiro,
    'contatos', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'cargo', c.cargo, 'telefone', c.telefone,
                   'email', c.email, 'principal', c.principal) order by c.principal desc, c.criado_em), '[]'::jsonb)
                 from public.parceiro_contatos c where c.parceiro_id = p_id and c.ativo),
    'epocas', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome) order by e.nome), '[]'::jsonb)
               from public.parceiro_epocas pe join public.parc_epocas e on e.id = pe.epoca_id where pe.parceiro_id = p_id),
    'interacoes', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'data', i.data, 'tipo_contato', i.tipo_contato, 'resumo', i.resumo,
                     'etapa_antes', i.etapa_antes, 'etapa_depois', i.etapa_depois, 'proximo_contato', i.proximo_contato,
                     'responsavel', public.nome_profissional(i.responsavel_id), 'criado_em', i.criado_em) order by i.data desc, i.criado_em desc), '[]'::jsonb)
                   from public.parceiro_interacoes i where i.parceiro_id = p_id)
  );
end;
$$;

-- Doações recebidas do parceiro: entradas de estoque e (só para quem acessa o financeiro) receitas. É uma consulta.
create or replace function public.historico_parceiro(p_parceiro uuid, p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_fin boolean := coalesce((select public.pode_gerir_financeiro()), false);
begin
  if not (select public.pode_ver_parceiros()) then raise exception 'Seu perfil não acessa os parceiros.' using errcode = '42501'; end if;
  if not exists (select 1 from public.parceiros where id = p_parceiro) then raise exception 'Parceiro não encontrado.' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'entradas', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'data', m.data, 'item', i.nome, 'quantidade', m.quantidade,
                   'unidade', i.unidade, 'observacao', m.observacao) order by m.data desc, m.criado_em desc), '[]'::jsonb)
                 from public.estoque_movimentos m join public.estoque_itens i on i.id = m.item_id
                 where m.parceiro_id = p_parceiro and m.tipo = 'entrada'
                   and (p_de is null or m.data >= p_de) and (p_ate is null or m.data <= p_ate)),
    'receitas', case when v_fin then (
                  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'data', l.data, 'numero', l.numero, 'descricao', l.descricao, 'valor', l.valor,
                    'projeto', (select string_agg(p.nome, ', ' order by p.nome) from public.fin_rateios r join public.fin_projetos p on p.id = r.projeto_id where r.lancamento_id = l.id),
                    'origem', l.origem,
                    'estornado', exists (select 1 from public.fin_lancamentos e where e.estorno_de = l.id)) order by l.data desc, l.numero desc), '[]'::jsonb)
                  from public.fin_lancamentos l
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

-- Prospecções em andamento ou com próximo contato marcado, ordenadas pelo próximo contato.
create or replace function public.acompanhamento_prospeccao()
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
begin
  if not (select public.pode_ver_parceiros()) then raise exception 'Seu perfil não acessa os parceiros.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'nome', p.nome, 'tipo', p.tipo, 'etapa', p.etapa, 'proximo_contato', p.proximo_contato,
      'situacao', case
        when p.proximo_contato is null then 'sem_data'
        when p.proximo_contato < current_date then 'atrasado'
        when p.proximo_contato = current_date then 'hoje'
        when p.proximo_contato <= current_date + 7 then 'semana'
        else 'futuro' end,
      'responsavel', public.nome_profissional(p.responsavel_id),
      'contato_principal', (select jsonb_build_object('nome', c.nome, 'telefone', c.telefone, 'email', c.email)
                            from public.parceiro_contatos c where c.parceiro_id = p.id and c.ativo
                            order by c.principal desc, c.criado_em limit 1),
      'ultima_interacao', (select jsonb_build_object('data', i.data, 'tipo_contato', i.tipo_contato, 'resumo', left(i.resumo, 140))
                           from public.parceiro_interacoes i where i.parceiro_id = p.id
                           order by i.data desc, i.criado_em desc limit 1)
    ) order by p.proximo_contato nulls last, lower(p.nome), p.id), '[]'::jsonb)
    from public.parceiros p
    where p.ativo and (p.etapa in ('a_contatar', 'em_contato', 'proposta_enviada') or p.proximo_contato is not null)
  );
end;
$$;

-- Busca curta para escolher o parceiro na entrada de estoque e na receita do financeiro.
create or replace function public.buscar_parceiros_resumo(p_termo text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_termo text := lower(trim(coalesce(p_termo, ''))); v_digitos text;
begin
  if not (coalesce((select public.pode_usar_estoque()), false) or coalesce((select public.pode_gerir_financeiro()), false)) then
    raise exception 'Seu perfil não consulta parceiros.' using errcode = '42501';
  end if;
  if length(v_termo) < 2 then return '[]'::jsonb; end if;
  v_digitos := nullif(regexp_replace(v_termo, '\D', '', 'g'), '');
  if length(coalesce(v_digitos, '')) < 3 then v_digitos := null; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'tipo', x.tipo, 'cidade', x.cidade) order by lower(x.nome), x.id), '[]'::jsonb)
    from (
      select p.id, p.nome, p.tipo, p.cidade from public.parceiros p
      where p.ativo and (position(v_termo in lower(p.nome)) > 0 or (v_digitos is not null and position(v_digitos in coalesce(p.documento, '')) > 0))
      order by lower(p.nome), p.id
      limit 20
    ) x
  );
end;
$$;

-- 10. Estoque: entrada com parceiro e movimentações com o nome do parceiro ---------------------------------------
-- A assinatura muda: a versão antiga é removida para não haver duas versões convivendo.
drop function if exists public.registrar_entrada_estoque(uuid, numeric, date, date, text, text, text);
create or replace function public.registrar_entrada_estoque(
  p_item uuid, p_quantidade numeric, p_validade date, p_data date,
  p_origem_tipo text, p_doador text, p_observacao text, p_parceiro uuid default null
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
  if p_origem_tipo is null or p_origem_tipo not in ('pessoa', 'empresa', 'campanha', 'compra', 'outro') then
    raise exception 'Informe a origem da entrada.' using errcode = '23514';
  end if;
  if p_parceiro is not null and not exists (select 1 from public.parceiros where id = p_parceiro and ativo) then
    raise exception 'Parceiro não encontrado ou desativado.' using errcode = '23514';
  end if;

  insert into public.estoque_lotes (item_id, validade) values (p_item, case when v_item.perecivel then p_validade end) returning id into v_lote;
  insert into public.estoque_movimentos (lote_id, item_id, tipo, quantidade, data, origem_tipo, doador, observacao, parceiro_id)
  values (v_lote, p_item, 'entrada', p_quantidade, coalesce(p_data, current_date), p_origem_tipo,
          nullif(trim(p_doador), ''), nullif(trim(p_observacao), ''), p_parceiro);
  return v_lote;
end;
$$;

drop function if exists public.estoque_movimentacoes(date, date, uuid, text, uuid, uuid);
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

-- 11. Financeiro: receita com parceiro, estorno copiando o parceiro e lista com o parceiro ---------------------------
-- p_lancamento: {tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, modo, parceiro_id}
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

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, origem, parceiro_id)
  values (v_tipo, v_data, v_descricao, v_valor, v_categoria, v_conta,
          nullif(trim(p_lancamento ->> 'documento'), ''), nullif(trim(p_lancamento ->> 'observacao'), ''), 'manual', v_parceiro)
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

-- Estorno: o lançamento inverso leva o mesmo parceiro (o total líquido do parceiro volta ao anterior).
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

  insert into public.fin_lancamentos (tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, origem, estorno_de, motivo_estorno, parceiro_id)
  values (v_original.tipo, current_date, left('Estorno: ' || v_original.descricao, 200), -v_original.valor, v_original.categoria_id,
          v_original.conta_id, v_original.documento, null, 'estorno', v_original.id, trim(p_motivo), v_original.parceiro_id)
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

-- Lista de lançamentos. p_filtros: {de, ate, tipo, projeto_id, centro_custo_id, categoria_id, conta_id, parceiro_id, busca, incluir_estornos}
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
      left join public.fin_lancamentos o on o.id = l.estorno_de
      left join public.fin_lancamentos e on e.estorno_de = l.id), '[]'::jsonb)
    )
  );
end;
$$;

-- 12. Permissões das funções ----------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'salvar_parc_epoca(uuid, text, boolean)',
    'salvar_parceiro(jsonb, jsonb, uuid[])',
    'registrar_interacao_parceiro(uuid, date, text, text, text, date)',
    'listar_parceiros(jsonb)',
    'parceiro_detalhe(uuid)',
    'historico_parceiro(uuid, date, date)',
    'acompanhamento_prospeccao()',
    'buscar_parceiros_resumo(text)',
    'registrar_entrada_estoque(uuid, numeric, date, date, text, text, text, uuid)',
    'estoque_movimentacoes(date, date, uuid, text, uuid, uuid, uuid)',
    'registrar_fin_lancamento(jsonb, jsonb)',
    'estornar_fin_lancamento(uuid, text)',
    'fin_lancamentos_lista(jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
