-- Sprint 10: consolidação e LGPD. Minimiza os dados do relatório cadastral, cria os totais de atendimentos com a
-- regra de "menos de 3", o painel inicial por perfil e a trilha de alterações dos perfis de acesso.
-- Aplicar no SQL Editor depois da 024. É segura para repetir.
--
-- Decisões:
--  1. "Menos de 3": todo grupo com 1 ou 2 pessoas sai com quantidade nula e menos_de_3 = true (contagem_protegida).
--     Zero continua zero. A regra vale nos totais de atendimentos, no painel (cadastros) e, na tela, nos relatórios
--     cadastrais (a máscara dos relatórios cadastrais é aplicada no navegador, porque os filtros são combinados lá).
--  2. dados_relatorio_cadastral deixa de devolver id e data de nascimento: devolve a idade em anos inteiros e
--     "familia" = md5 do id da família (só para contar famílias distintas, sem permitir ligar ao cadastro).
--  3. relatorio_atendimentos_totais: só psicólogo (área psicológica) e assistente social (área social), cada um
--     só da própria área. Devolve contagens sem nomes (por mês, por tipo e pela situação atual dos encaminhamentos),
--     pessoas distintas e total, todas com a máscara.
--  4. painel_inicial: cada bloco só aparece quando o perfil tem a permissão correspondente (as próprias funções
--     pode_* e as consultas de cada módulo, que conferem a permissão de novo).
--  5. Trilha de perfis_acesso: gatilho próprio (registrar_auditoria_perfis), porque a chave da tabela é user_id e
--     as contas são criadas pela API com a chave de serviço (auth.uid() nulo): o autor vem de atualizado_por.
--     pode_ver_auditoria ganha o ramo 'perfis_acesso' (só admin), mantendo os ramos da 020 a 023.
--     atualizar_atualizado_em passa a manter o atualizado_por informado quando não há usuário logado (API).
--  6. auditoria_listar: só admin; filtros tabela, período (de/até) e usuário; até 2000 linhas.
--  7. As funções novas não ficam disponíveis para anon. Endurecimento: o anônimo perde os grants de tabela herdados
--     (fica só o insert do pedido de acesso, como na 003) e ninguém mantém truncate, references ou trigger.
-- Nenhum dado existente é alterado ou apagado.

-- 1. Máscara de contagens ------------------------------------------------------------------------------------------
create or replace function public.contagem_protegida(p_n bigint)
returns jsonb language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'quantidade', case when coalesce(p_n, 0) between 1 and 2 then null else coalesce(p_n, 0) end,
    'menos_de_3', coalesce(p_n, 0) between 1 and 2);
$$;

-- 2. Relatório cadastral minimizado (sem id e sem data de nascimento) --------------------------------------------
create or replace function public.dados_relatorio_cadastral()
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
begin
  if not coalesce((select public.papel_atual()) in ('admin', 'administrativo', 'psicologo', 'assistente_social'), false) then
    raise exception 'Seu perfil não acessa os relatórios cadastrais.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'idade', case when p.data_nascimento is null or p.data_nascimento > current_date then null
                    else extract(year from age(current_date, p.data_nascimento))::int end,
      'sexo', p.sexo,
      'forma_entrada', p.forma_entrada,
      'motivo_encaminhamento', p.motivo_encaminhamento,
      'situacao_prioritaria', p.situacao_prioritaria,
      'escola', p.escola,
      'data_entrada', p.data_entrada,
      'familia', md5(coalesce(p.familia_id, p.id)::text),
      'bairro', f.bairro
    )), '[]'::jsonb)
    from public.pessoas_atendidas p
    left join public.familias f on f.id = p.familia_id
    where p.status = 'ativo'
  );
end;
$$;

-- 3. Totais de atendimentos (sem nomes, com "menos de 3") ---------------------------------------------------------
create or replace function public.relatorio_atendimentos_totais(p_de date, p_ate date)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_area text := case (select public.papel_atual()) when 'psicologo' then 'psicologico' when 'assistente_social' then 'social' end;
begin
  if v_area is null or not (select public.pode_ler_atendimentos(v_area)) then
    raise exception 'Seu perfil não acessa os totais de atendimentos.' using errcode = '42501';
  end if;
  if p_de is not null and p_ate is not null and p_de > p_ate then
    raise exception 'O início do período não pode ser depois do fim.' using errcode = '23514';
  end if;
  return (
    with base as (
      select a.id, a.pessoa_atendida_id, a.tipo_id, (a.data_hora)::date as dia
      from public.atendimentos a
      where a.area = v_area
        and (p_de is null or (a.data_hora)::date >= p_de)
        and (p_ate is null or (a.data_hora)::date <= p_ate)
    ), por_mes as (
      select to_char(date_trunc('month', b.dia), 'YYYY-MM') as rotulo, count(*) as n from base b group by 1
    ), por_tipo as (
      select coalesce(t.nome, 'Sem tipo') as rotulo, count(*) as n
      from base b left join public.tipos_atendimento t on t.id = b.tipo_id group by 1
    ), situacoes as (
      select coalesce((select ev.situacao from public.encaminhamento_eventos ev where ev.encaminhamento_id = e.id
                       order by ev.criado_em desc, ev.id desc limit 1), 'encaminhado') as situacao
      from public.encaminhamentos e join base b on b.id = e.atendimento_id
    ), por_situacao as (
      select case s.situacao when 'encaminhado' then 'Encaminhado' when 'em_andamento' then 'Em andamento'
                             when 'concluido' then 'Concluído' when 'sem_retorno' then 'Sem retorno' else s.situacao end as rotulo,
             count(*) as n
      from situacoes s group by 1
    )
    select jsonb_build_object(
      'area', v_area,
      'periodo', jsonb_build_object('de', p_de, 'ate', p_ate),
      'total', public.contagem_protegida((select count(*) from base)),
      'pessoas_distintas', public.contagem_protegida((select count(distinct b.pessoa_atendida_id) from base b)),
      'encaminhamentos', public.contagem_protegida((select count(*) from situacoes)),
      'por_mes', coalesce((select jsonb_agg(jsonb_build_object('rotulo', m.rotulo) || public.contagem_protegida(m.n) order by m.rotulo) from por_mes m), '[]'::jsonb),
      'por_tipo', coalesce((select jsonb_agg(jsonb_build_object('rotulo', t.rotulo) || public.contagem_protegida(t.n) order by t.n desc, t.rotulo) from por_tipo t), '[]'::jsonb),
      'por_situacao_encaminhamento', coalesce((select jsonb_agg(jsonb_build_object('rotulo', s.rotulo) || public.contagem_protegida(s.n) order by s.n desc, s.rotulo) from por_situacao s), '[]'::jsonb)
    )
  );
end;
$$;

-- 4. Painel inicial por perfil ------------------------------------------------------------------------------------
create or replace function public.painel_inicial()
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_papel text := (select public.papel_atual());
  v_hoje date := current_date;
  v_semana date := date_trunc('week', current_date)::date;
  v_area text;
  v_r jsonb;
  v_aux jsonb;
begin
  if v_papel is null then raise exception 'Seu perfil de acesso não está ativo.' using errcode = '42501'; end if;
  v_r := jsonb_build_object('papel', v_papel, 'hoje', v_hoje);

  -- Cadastros: totais com "menos de 3" (a recepção também vê; o educador não).
  if v_papel in ('admin', 'administrativo', 'recepcao', 'psicologo', 'assistente_social') then
    select jsonb_build_object(
      'ativos', public.contagem_protegida(count(*)),
      'prioritarios', public.contagem_protegida(count(*) filter (where nullif(btrim(p.situacao_prioritaria), '') is not null)))
    into v_aux from public.pessoas_atendidas p where p.status = 'ativo';
    v_r := v_r || jsonb_build_object('cadastros', v_aux);
  end if;

  -- Atividades: o educador conta só as próprias turmas.
  if (select public.pode_gerir_turmas()) or v_papel = 'educador' then
    with visiveis as (select t.id, t.status from public.turmas t where public.pode_acessar_turma(t.id))
    select jsonb_build_object(
      'turmas_ativas', (select count(*) from visiveis v where v.status = 'ativa'),
      'encontros_semana', (select count(*) from public.encontros e join visiveis v on v.id = e.turma_id
                           where e.data between v_semana and v_semana + 6 and e.status = 'realizado'))
    into v_aux;
    v_r := v_r || jsonb_build_object('atividades', v_aux);
  end if;

  if (select public.pode_usar_estoque()) then
    select jsonb_build_object(
      'vencidos', count(*) filter (where coalesce((i ->> 'vencido')::numeric, 0) > 0),
      'a_vencer', count(*) filter (where coalesce((i ->> 'a_vencer')::numeric, 0) > 0),
      'abaixo_minimo', count(*) filter (where (i ->> 'estoque_minimo') is not null and (i ->> 'saldo')::numeric < (i ->> 'estoque_minimo')::numeric))
    into v_aux from jsonb_array_elements(public.estoque_saldos() -> 'itens') i;
    v_r := v_r || jsonb_build_object('estoque', v_aux);
  end if;

  if (select public.pode_gerir_financeiro()) then
    v_aux := public.fin_painel();
    v_r := v_r || jsonb_build_object('financeiro', jsonb_build_object(
      'projetos_ativos', coalesce((v_aux -> 'totais' ->> 'projetos_ativos')::int, 0),
      'alertas', (select count(*) from jsonb_array_elements(v_aux -> 'projetos') p where (p ->> 'alerta') is not null),
      'saldo_total', coalesce((v_aux -> 'totais' ->> 'saldo_ativos')::numeric, 0)));

    select jsonb_build_object('campanhas_ativas', count(*), 'percentual_medio', round(avg((c ->> 'percentual')::numeric), 1))
    into v_aux from jsonb_array_elements(public.captacao_painel('{"situacao": "ativa"}'::jsonb) -> 'campanhas') c;
    v_r := v_r || jsonb_build_object('captacao', v_aux);
  end if;

  if (select public.pode_ver_parceiros()) then
    select jsonb_build_object(
      'contatos_atrasados', count(*) filter (where p ->> 'situacao' = 'atrasado'),
      'contatos_semana', count(*) filter (where p ->> 'situacao' in ('hoje', 'semana')))
    into v_aux from jsonb_array_elements(public.acompanhamento_prospeccao()) p;
    v_r := v_r || jsonb_build_object('parceiros', v_aux);
  end if;

  if (select public.pode_gerir_patrimonio()) then
    select jsonb_build_object(
      'bens_ativos', (select count(*) from public.pat_bens b where b.situacao <> 'baixado'),
      'em_manutencao', (select count(*) from public.pat_bens b where b.situacao = 'manutencao'),
      'locais_sem_conferencia_90d', (select count(*) from public.pat_localizacoes l where l.ativo
        and not exists (select 1 from public.pat_conferencias c where c.localizacao_id = l.id and c.data >= v_hoje - 90)))
    into v_aux;
    v_r := v_r || jsonb_build_object('patrimonio', v_aux);
  end if;

  v_area := case v_papel when 'psicologo' then 'psicologico' when 'assistente_social' then 'social' end;
  if v_area is not null and (select public.pode_ler_atendimentos(v_area)) then
    v_r := v_r || jsonb_build_object('atendimentos', jsonb_build_object(
      'meus_no_mes', (select count(*) from public.atendimentos a
                      where a.area = v_area and a.profissional_id = (select auth.uid())
                        and date_trunc('month', a.data_hora) = date_trunc('month', now()))));
  end if;

  return v_r;
end;
$$;

-- 5. Trilha de alterações dos perfis de acesso ---------------------------------------------------------------------
-- Gatilho de atualizado_em (familias, pessoas_atendidas, consentimentos_cadastro e perfis_acesso): com usuário logado
-- nada muda; sem usuário (API com a chave de serviço, que altera perfis_acesso) mantém o atualizado_por informado,
-- em vez de apagá-lo. Assim a trilha sabe qual administrador alterou o perfil.
create or replace function public.atualizar_atualizado_em()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.atualizado_em = now();
  new.atualizado_por = coalesce((select auth.uid()), new.atualizado_por);
  return new;
end;
$$;

create or replace function public.registrar_auditoria_perfis()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  -- A API cria e altera perfis com a chave de serviço (auth.uid() nulo): o autor vem de atualizado_por.
  if tg_op = 'INSERT' then
    insert into public.auditoria (tabela, registro_id, acao, antes, depois, usuario_id)
    values ('perfis_acesso', new.user_id, 'insert', null, to_jsonb(new), coalesce((select auth.uid()), new.atualizado_por));
  elsif (to_jsonb(old) - 'atualizado_em' - 'atualizado_por') is distinct from (to_jsonb(new) - 'atualizado_em' - 'atualizado_por') then
    insert into public.auditoria (tabela, registro_id, acao, antes, depois, usuario_id)
    values ('perfis_acesso', new.user_id, 'update', to_jsonb(old), to_jsonb(new), coalesce((select auth.uid()), new.atualizado_por));
  end if;
  return null;
end;
$$;

drop trigger if exists auditoria_perfis_acesso on public.perfis_acesso;
create trigger auditoria_perfis_acesso after insert or update on public.perfis_acesso
  for each row execute function public.registrar_auditoria_perfis();

-- Mantém os ramos do financeiro (020), parceiros (021), patrimônio (022) e captação (023); acrescenta perfis_acesso.
create or replace function public.pode_ver_auditoria(p_tabela text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(case
    when left(coalesce(p_tabela, ''), 4) = 'fin_' then (select public.pode_gerir_financeiro())
    when left(coalesce(p_tabela, ''), 4) = 'parc' then (select public.pode_gerir_parceiros())
    when left(coalesce(p_tabela, ''), 4) = 'pat_' then (select public.pode_gerir_patrimonio())
    when left(coalesce(p_tabela, ''), 4) = 'cap_' then (select public.pode_gerir_financeiro())
    when p_tabela = 'perfis_acesso' then (select public.papel_atual()) = 'admin'
    else false
  end, false);
$$;

-- 6. Trilha de alterações completa (só admin) -----------------------------------------------------------------------
create or replace function public.auditoria_listar(p_filtros jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' set timezone = 'America/Sao_Paulo'
as $$
declare
  v_f jsonb := coalesce(p_filtros, '{}'::jsonb);
  v_tabela text := nullif(btrim(v_f ->> 'tabela'), '');
  v_usuario text := nullif(btrim(v_f ->> 'usuario_id'), '');
  v_de_txt text := nullif(btrim(v_f ->> 'de'), '');
  v_ate_txt text := nullif(btrim(v_f ->> 'ate'), '');
  v_limite_txt text := nullif(btrim(v_f ->> 'limite'), '');
  v_de date;
  v_ate date;
  v_limite int := 500;
begin
  if coalesce((select public.papel_atual()), '') <> 'admin' then
    raise exception 'Somente a coordenação acessa a trilha de alterações.' using errcode = '42501';
  end if;
  if v_de_txt is not null and v_de_txt !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inicial inválida.' using errcode = '23514'; end if;
  if v_ate_txt is not null and v_ate_txt !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data final inválida.' using errcode = '23514'; end if;
  if v_usuario is not null and v_usuario !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'Usuário inválido.' using errcode = '23514';
  end if;
  if v_limite_txt is not null then
    if v_limite_txt !~ '^\d{1,6}$' then raise exception 'Limite inválido.' using errcode = '23514'; end if;
    v_limite := least(greatest(v_limite_txt::int, 1), 2000);
  end if;
  v_de := v_de_txt::date;
  v_ate := v_ate_txt::date;
  if v_de is not null and v_ate is not null and v_de > v_ate then
    raise exception 'O início do período não pode ser depois do fim.' using errcode = '23514';
  end if;

  return (
    with filtradas as (
      select a.* from public.auditoria a
      where (v_tabela is null or a.tabela = v_tabela)
        and (v_usuario is null or a.usuario_id = v_usuario::uuid)
        and (v_de is null or (a.em)::date >= v_de)
        and (v_ate is null or (a.em)::date <= v_ate)
    ), pagina as (
      select f.* from filtradas f order by f.em desc, f.id desc limit v_limite
    )
    select jsonb_build_object(
      'total', (select count(*) from filtradas),
      'limite', v_limite,
      'tabelas', coalesce((select jsonb_agg(t.tabela order by t.tabela) from (select distinct a.tabela from public.auditoria a) t), '[]'::jsonb),
      'usuarios', coalesce((select jsonb_agg(jsonb_build_object('id', u.usuario_id, 'nome', coalesce(public.nome_profissional(u.usuario_id), 'Usuário removido'))
                                             order by public.nome_profissional(u.usuario_id))
                            from (select distinct a.usuario_id from public.auditoria a where a.usuario_id is not null) u), '[]'::jsonb),
      'linhas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'em', p.em, 'tabela', p.tabela, 'registro_id', p.registro_id, 'acao', p.acao,
        'usuario', public.nome_profissional(p.usuario_id),
        'descricao', coalesce(p.depois ->> 'nome', p.antes ->> 'nome', p.depois ->> 'descricao', p.antes ->> 'descricao',
                              case when p.depois ? 'numero' then 'nº ' || (p.depois ->> 'numero') end),
        'campos_alterados', (
          select coalesce(jsonb_agg(jsonb_build_object('campo', k.chave, 'antes', p.antes -> k.chave, 'depois', p.depois -> k.chave) order by k.chave), '[]'::jsonb)
          from (select distinct jsonb_object_keys(coalesce(p.antes, '{}'::jsonb) || coalesce(p.depois, '{}'::jsonb)) as chave) k
          where k.chave not in ('id', 'user_id', 'criado_em', 'criado_por', 'atualizado_em', 'atualizado_por')
            and (p.antes -> k.chave) is distinct from (p.depois -> k.chave)
            and not (p.antes is null and coalesce(p.depois -> k.chave, 'null'::jsonb) = 'null'::jsonb))
      ) order by p.em desc, p.id desc) from pagina p), '[]'::jsonb)
    )
  );
end;
$$;

-- 7. Revisão dos grants (consulta para rodar à mão; o resultado esperado está em docs/lgpd-seguranca.md) -----------
-- Tabelas de public com insert, update ou delete direto para authenticated (as tabelas das migrations 018 a 025 não
-- podem aparecer; as que aparecem são as dos módulos antigos, protegidas por RLS):
--
-- select table_name, string_agg(privilege_type, ', ' order by privilege_type) as privilegios
-- from information_schema.role_table_grants
-- where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
-- group by table_name order by table_name;

-- 7b. Endurecimento dos grants antigos: o anônimo só envia o pedido de acesso (insert de nome, e-mail e área em
-- solicitacoes_acesso); ninguém recebe truncate, references ou trigger pela API (truncate não passa pelo RLS).
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' loop
    execute format('revoke truncate, references, trigger on table public.%I from anon, authenticated', t);
    execute format('revoke all on table public.%I from anon', t);
  end loop;
end $$;
grant insert (nome, email, area) on public.solicitacoes_acesso to anon;

-- 8. Permissões das funções ----------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'contagem_protegida(bigint)',
    'dados_relatorio_cadastral()',
    'relatorio_atendimentos_totais(date, date)',
    'painel_inicial()',
    'pode_ver_auditoria(text)',
    'auditoria_listar(jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.registrar_auditoria_perfis() from public, anon, authenticated;

notify pgrst, 'reload schema';
