-- Regras de acesso conforme as respostas do Instituto ("Proposta de sigilo e perfis", validação da equipe).
-- Aplicar no SQL Editor depois da 016. É segura para repetir.
--
--  1. Novo perfil "administrativo", com as mesmas permissões da coordenação (exceto gerenciar usuários).
--  2. Cadastro completo (ler e editar): recepção, psicóloga e assistente social.
--     Coordenação e administrativo leem só identificação, contato e endereço (função própria, sem acesso às tabelas).
--  3. Relatórios cadastrais (totais, sem nomes): coordenação, administrativo, psicóloga e assistente social.
--     A recepção não vê relatórios.
--  4. Coordenação não lê atendimentos sociais nem encaminhamentos (decisão 1).
--  5. Psicóloga vê só data, profissional e tipo dos atendimentos sociais, sem motivo, relato nem encaminhamentos.
--  6. Fim do acesso temporário: na ausência da profissional, ninguém acessa até a volta (decisão 6).
--  7. Relato só em texto livre (decisão 10): o banco passa a exigir o relato em novos registros e correções.

-- 1. Perfil administrativo ------------------------------------------------------------------------
alter table public.perfis_acesso drop constraint if exists perfis_acesso_papel_check;
alter table public.perfis_acesso add constraint perfis_acesso_papel_check
  check (papel in ('admin', 'administrativo', 'recepcao', 'psicologo', 'assistente_social', 'educador'));

-- Coordenação e administrativo gerenciam turmas e catálogos, como a recepção.
create or replace function public.pode_gerir_turmas()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public.papel_atual()) in ('admin', 'administrativo', 'recepcao'), false);
$$;

-- 2. Cadastro completo só para recepção, psicóloga e assistente social -----------------------------
create or replace function public.pode_editar_cadastro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select public.papel_atual()) in ('recepcao', 'psicologo', 'assistente_social'), false);
$$;
revoke all on function public.pode_editar_cadastro() from public;
grant execute on function public.pode_editar_cadastro() to authenticated;

drop policy if exists "equipe autorizada acessa familias" on public.familias;
create policy "equipe autorizada acessa familias" on public.familias for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada acessa cadastros" on public.pessoas_atendidas;
create policy "equipe autorizada acessa cadastros" on public.pessoas_atendidas for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada acessa consentimentos" on public.consentimentos_cadastro;
create policy "equipe autorizada acessa consentimentos" on public.consentimentos_cadastro for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada acessa responsaveis" on public.responsaveis_familiares;
create policy "equipe autorizada acessa responsaveis" on public.responsaveis_familiares for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada acessa interesses" on public.pessoa_atividade_interesse;
create policy "equipe autorizada acessa interesses" on public.pessoa_atividade_interesse for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada acessa programas de interesse" on public.pessoa_programa_interesse;
create policy "equipe autorizada acessa programas de interesse" on public.pessoa_programa_interesse for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada acessa beneficios informados" on public.pessoa_beneficio;
create policy "equipe autorizada acessa beneficios informados" on public.pessoa_beneficio for all to authenticated
using ((select public.pode_editar_cadastro())) with check ((select public.pode_editar_cadastro()));

-- A leitura separada da psicóloga e da assistente social (migration 007) fica coberta pela regra acima.
do $$
declare t text;
begin
  foreach t in array array[
    'familias', 'pessoas_atendidas', 'consentimentos_cadastro', 'responsaveis_familiares',
    'pessoa_atividade_interesse', 'pessoa_programa_interesse', 'pessoa_beneficio'
  ] loop
    execute format('drop policy if exists "profissionais leem cadastro" on public.%I', t);
  end loop;
end $$;

-- Foto de identificação e termo assinado: os mesmos três perfis.
drop policy if exists "profissionais leem arquivos de cadastro" on storage.objects;

drop policy if exists "equipe autorizada le arquivos de cadastro" on storage.objects;
create policy "equipe autorizada le arquivos de cadastro" on storage.objects for select to authenticated
using (bucket_id = 'cadastros-privados' and (select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada envia arquivos de cadastro" on storage.objects;
create policy "equipe autorizada envia arquivos de cadastro" on storage.objects for insert to authenticated
with check (bucket_id = 'cadastros-privados' and (select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada atualiza arquivos de cadastro" on storage.objects;
create policy "equipe autorizada atualiza arquivos de cadastro" on storage.objects for update to authenticated
using (bucket_id = 'cadastros-privados' and (select public.pode_editar_cadastro()))
with check (bucket_id = 'cadastros-privados' and (select public.pode_editar_cadastro()));

drop policy if exists "equipe autorizada remove arquivos de cadastro" on storage.objects;
create policy "equipe autorizada remove arquivos de cadastro" on storage.objects for delete to authenticated
using (bucket_id = 'cadastros-privados' and (select public.pode_editar_cadastro()));

-- Coordenação e administrativo: só identificação, contato e endereço, sem editar.
create or replace function public.listar_contatos_cadastro(
  p_busca text default '',
  p_status text default 'ativo',
  p_limite integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_busca text := lower(trim(coalesce(p_busca, '')));
  v_total integer;
  v_itens jsonb;
begin
  if not coalesce((select public.papel_atual()) in ('admin', 'administrativo'), false) then
    raise exception 'Seu perfil não acessa esta consulta.' using errcode = '42501';
  end if;

  select count(*) into v_total
  from public.pessoas_atendidas p
  where (p_status = 'todos' or p.status = p_status)
    and (v_busca = '' or lower(p.nome_completo) like '%' || v_busca || '%');

  select coalesce(jsonb_agg(x.item order by x.nome), '[]'::jsonb) into v_itens
  from (
    select p.nome_completo as nome, jsonb_build_object(
      'id', p.id,
      'nome', p.nome_completo,
      'data_nascimento', p.data_nascimento,
      'status', p.status,
      'telefone', p.telefone,
      'whatsapp', p.telefone_whatsapp,
      'email', p.email,
      'contato_emergencia_nome', p.contato_emergencia_nome,
      'contato_emergencia_telefone', p.contato_emergencia_telefone,
      'contato_adicional_nome', p.contato_adicional_nome,
      'contato_adicional_telefone', p.contato_adicional_telefone,
      'contato_adicional_vinculo', p.contato_adicional_vinculo,
      'telefone_familia', f.telefone,
      'cep', f.cep,
      'logradouro', f.logradouro,
      'numero', f.numero_endereco,
      'complemento', f.complemento,
      'endereco', f.endereco,
      'bairro', f.bairro,
      'municipio', f.municipio,
      'estado', f.estado,
      'ponto_referencia', f.ponto_referencia,
      'responsaveis', (
        select coalesce(jsonb_agg(jsonb_build_object('nome', r.nome_completo, 'parentesco', r.parentesco, 'telefone', r.telefone)
                                  order by r.parentesco), '[]'::jsonb)
        from public.responsaveis_familiares r where r.pessoa_atendida_id = p.id
      )
    ) as item
    from public.pessoas_atendidas p
    left join public.familias f on f.id = p.familia_id
    where (p_status = 'todos' or p.status = p_status)
      and (v_busca = '' or lower(p.nome_completo) like '%' || v_busca || '%')
    order by p.nome_completo
    limit least(greatest(coalesce(p_limite, 20), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
  ) x;

  return jsonb_build_object('total', v_total, 'itens', v_itens);
end;
$$;
revoke all on function public.listar_contatos_cadastro(text, text, integer, integer) from public;
grant execute on function public.listar_contatos_cadastro(text, text, integer, integer) to authenticated;

-- Montar turmas continua possível para quem gere turmas sem ver o cadastro completo.
create or replace function public.buscar_pessoas_turma(p_termo text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_termo text := lower(trim(coalesce(p_termo, '')));
begin
  if not (select public.pode_gerir_turmas()) then
    raise exception 'Seu perfil não monta turmas.' using errcode = '42501';
  end if;
  if length(v_termo) < 2 then return '[]'::jsonb; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nome_completo', p.nome_completo, 'data_nascimento', p.data_nascimento, 'status', p.status)
                              order by p.nome_completo), '[]'::jsonb)
    from (select * from public.pessoas_atendidas
          where lower(nome_completo) like '%' || v_termo || '%'
          order by nome_completo limit 20) p
  );
end;
$$;
revoke all on function public.buscar_pessoas_turma(text) from public;
grant execute on function public.buscar_pessoas_turma(text) to authenticated;

create or replace function public.sugerir_participantes(p_turma uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.pode_gerir_turmas()) then
    raise exception 'Seu perfil não monta turmas.' using errcode = '42501';
  end if;
  return (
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
      )
  );
end;
$$;

-- Incluir participantes verifica a pessoa sem depender de quem pode ler o cadastro.
-- A função já confere se o perfil gerencia turmas antes de qualquer alteração.
alter function public.atualizar_participantes_turma(uuid, uuid[], uuid[], text) security definer;

-- 3. Relatórios cadastrais: dados sem nomes, só para os perfis autorizados -----------------------
create or replace function public.dados_relatorio_cadastral()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce((select public.papel_atual()) in ('admin', 'administrativo', 'psicologo', 'assistente_social'), false) then
    raise exception 'Seu perfil não acessa os relatórios cadastrais.' using errcode = '42501';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'data_nascimento', p.data_nascimento,
      'sexo', p.sexo,
      'forma_entrada', p.forma_entrada,
      'motivo_encaminhamento', p.motivo_encaminhamento,
      'situacao_prioritaria', p.situacao_prioritaria,
      'escola', p.escola,
      'data_entrada', p.data_entrada,
      'familia_id', p.familia_id,
      'bairro', f.bairro
    )), '[]'::jsonb)
    from public.pessoas_atendidas p
    left join public.familias f on f.id = p.familia_id
    where p.status = 'ativo'
  );
end;
$$;
revoke all on function public.dados_relatorio_cadastral() from public;
grant execute on function public.dados_relatorio_cadastral() to authenticated;

-- 4 e 6. Leitura de atendimentos: só a profissional da área, sem acesso temporário -----------------
create or replace function public.pode_ler_atendimentos(p_area text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    case p_area
      when 'psicologico' then (select public.papel_atual()) = 'psicologo'
      when 'social' then (select public.papel_atual()) = 'assistente_social'
      else false
    end, false);
$$;

drop policy if exists "admin gerencia acessos temporarios" on public.acessos_temporarios;
update public.acessos_temporarios set revogado = true where not revogado;
revoke insert, update, delete on public.acessos_temporarios from authenticated;

-- 5. Psicóloga vê data, profissional e tipo dos atendimentos sociais (a tabela não guarda conteúdo).
drop policy if exists "psicologa ve agenda dos atendimentos sociais" on public.atendimentos;
create policy "psicologa ve agenda dos atendimentos sociais" on public.atendimentos for select to authenticated
using (area = 'social' and (select public.papel_atual()) = 'psicologo');

create or replace function public.listar_historico_atendimentos(p_pessoa uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_area text;
  v_resultado jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'É necessário entrar no sistema.' using errcode = '42501';
  end if;

  foreach v_area in array array['social', 'psicologico'] loop
    if (select public.pode_ler_atendimentos(v_area)) then
      insert into public.acessos_historico (pessoa_atendida_id, area) values (p_pessoa, v_area);
    end if;
  end loop;

  -- Atendimentos de outra área chegam só com data, tipo e profissional ("restrito").
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id,
    'area', a.area,
    'data_hora', a.data_hora,
    'tipo', t.nome,
    'profissional', (select public.nome_profissional(a.profissional_id)),
    'meu', a.profissional_id = (select auth.uid()),
    'restrito', v.atendimento_id is null,
    'versao', v.versao,
    'total_versoes', case when v.atendimento_id is null then null
                          else (select count(*) from public.atendimento_versoes x where x.atendimento_id = a.id) end,
    'atualizado_em', v.criado_em,
    'motivo', v.motivo,
    'relato', v.relato,
    'combinados', v.combinados,
    'encaminhamentos', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id,
        'destino', coalesce(d.nome, e.destino_outro),
        'destino_outro', e.destino_outro,
        'data', e.data_encaminhamento,
        'situacao', ev.situacao,
        'retorno', ev.retorno
      ) order by e.criado_em), '[]'::jsonb)
      from public.encaminhamentos e
      left join public.destinos_encaminhamento d on d.id = e.destino_id
      left join lateral (
        select situacao, retorno from public.encaminhamento_eventos
        where encaminhamento_id = e.id order by criado_em desc limit 1
      ) ev on true
      where e.atendimento_id = a.id
    )
  ) order by a.data_hora desc), '[]'::jsonb)
  into v_resultado
  from public.atendimentos a
  left join lateral (
    select * from public.atendimento_versoes where atendimento_id = a.id order by versao desc limit 1
  ) v on true
  left join public.tipos_atendimento t on t.id = a.tipo_id
  where a.pessoa_atendida_id = p_pessoa;

  return v_resultado;
end;
$$;

-- 7. Relato em texto livre: obrigatório em novos registros e em correções ------------------------
create or replace function public.exigir_relato_atendimento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if nullif(trim(coalesce(new.relato, '')), '') is null then
    raise exception 'Escreva o relato do atendimento.' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists exigir_relato_atendimento on public.atendimento_versoes;
create trigger exigir_relato_atendimento
before insert on public.atendimento_versoes
for each row execute function public.exigir_relato_atendimento();

notify pgrst, 'reload schema';
