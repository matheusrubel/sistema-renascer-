-- Correções das Sprints 6 a 9 apontadas nos testes. Aplicar no SQL Editor depois da 023. É segura para repetir
-- (só create or replace de funções; nenhuma tabela ou dado muda).
--
--  1. (020) registrar_auditoria ignora atualizado_em/atualizado_por ao decidir se houve mudança, e
--     historico_alteracoes omite entradas 'update' sem nenhum campo alterado (gravadas antes desta correção).
--  2. (021) salvar_parceiro: gravações simultâneas com o mesmo CPF/CNPJ esbarram no índice único
--     parceiros_documento_idx; a violação vira a mesma mensagem da validação.
--  3. (021) registrar_interacao_parceiro recusa parceiro desativado.
--  4. (022) salvar_bem recusa despesa que já tem estorno.

-- 1. Auditoria sem entradas vazias.
CREATE OR REPLACE FUNCTION public.registrar_auditoria()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op = 'INSERT' then
    insert into public.auditoria (tabela, registro_id, acao, antes, depois)
    values (tg_table_name, (to_jsonb(new) ->> 'id')::uuid, 'insert', null, to_jsonb(new));
  elsif (to_jsonb(old) - 'atualizado_em' - 'atualizado_por') is distinct from (to_jsonb(new) - 'atualizado_em' - 'atualizado_por') then
    insert into public.auditoria (tabela, registro_id, acao, antes, depois)
    values (tg_table_name, (to_jsonb(new) ->> 'id')::uuid, 'update', to_jsonb(old), to_jsonb(new));
  end if;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.historico_alteracoes(p_tabela text, p_registro uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not (select public.pode_ver_auditoria(p_tabela)) then raise exception 'Seu perfil não acessa este histórico.' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'acao', a.acao, 'em', a.em, 'usuario', public.nome_profissional(a.usuario_id),
      'campos_alterados', c.campos
    ) order by a.em desc, a.id desc), '[]'::jsonb)
    from public.auditoria a
    cross join lateral (
      select (
        select coalesce(jsonb_agg(jsonb_build_object('campo', k.chave, 'antes', a.antes -> k.chave, 'depois', a.depois -> k.chave) order by k.chave), '[]'::jsonb)
        from (select distinct jsonb_object_keys(coalesce(a.antes, '{}'::jsonb) || coalesce(a.depois, '{}'::jsonb)) as chave) k
        where k.chave not in ('id', 'criado_em', 'criado_por', 'atualizado_em', 'atualizado_por')
          and (a.antes -> k.chave) is distinct from (a.depois -> k.chave)
          and not (a.antes is null and coalesce(a.depois -> k.chave, 'null'::jsonb) = 'null'::jsonb)
      ) as campos
    ) c
    where a.tabela = p_tabela and a.registro_id = p_registro
      -- Gravações sem mudança real (só autoria/carimbo de data) não aparecem no histórico.
      and not (a.acao = 'update' and c.campos = '[]'::jsonb)
  );
end;
$function$;

-- 2. CPF/CNPJ duplicado em gravações simultâneas.
CREATE OR REPLACE FUNCTION public.salvar_parceiro(p_dados jsonb, p_contatos jsonb, p_epocas uuid[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_restricao text;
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
exception when unique_violation then
  -- Duas gravações simultâneas com o mesmo documento passam pela validação acima; o índice único decide.
  get stacked diagnostics v_restricao = constraint_name;
  if v_restricao = 'parceiros_documento_idx' then
    raise exception 'Já existe um parceiro com este CPF/CNPJ.' using errcode = '23505';
  end if;
  raise;
end;
$function$;

-- 3. Parceiro desativado não recebe novas interações.
CREATE OR REPLACE FUNCTION public.registrar_interacao_parceiro(p_parceiro uuid, p_data date, p_tipo text, p_resumo text, p_etapa text, p_proximo_contato date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
declare v_etapa_atual text; v_ativo boolean; v_etapa text := nullif(trim(coalesce(p_etapa, '')), ''); v_resumo text := trim(coalesce(p_resumo, '')); v_id uuid;
begin
  if not (select public.pode_gerir_parceiros()) then raise exception 'Somente a coordenação e o administrativo editam parceiros.' using errcode = '42501'; end if;
  select etapa, ativo into v_etapa_atual, v_ativo from public.parceiros where id = p_parceiro for update;
  if v_etapa_atual is null then raise exception 'Parceiro não encontrado.' using errcode = 'P0002'; end if;
  if not v_ativo then raise exception 'Reative o parceiro para registrar contatos.' using errcode = '23514'; end if;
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
$function$;

-- 4. Bem de compra não pode ser ligado a despesa estornada.
CREATE OR REPLACE FUNCTION public.salvar_bem(p_dados jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET "TimeZone" TO 'America/Sao_Paulo'
AS $function$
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
    -- Despesa já estornada não pode ser escolhida (um bem que já estava ligado a ela continua editável).
    if v_lancamento is distinct from v_atual.lancamento_id
       and exists (select 1 from public.fin_lancamentos where estorno_de = v_lancamento) then
      raise exception 'Esta despesa foi estornada; escolha outra.' using errcode = '23514';
    end if;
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
$function$;
