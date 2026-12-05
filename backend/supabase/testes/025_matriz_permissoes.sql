-- Matriz de permissões: todos os módulos × os 6 perfis (e o acesso anônimo).
-- Rodar INTEIRO no SQL Editor do Supabase (ou com psql). Tudo acontece dentro de begin ... rollback: nenhum resíduo.
-- Critério: a consulta final não pode trazer nenhuma linha com ok = false (as falhas aparecem primeiro).
--
-- Padrão dos testes (docs/lgpd-seguranca.md): usuários fictícios (teste+papel@exemplo.invalid) com perfil em
-- perfis_acesso; pg_temp.testar troca o usuário (request.jwt.claims) e o papel do banco (authenticated ou anon),
-- executa o comando e registra se o resultado foi o esperado.

begin;

-- 1. Usuários fictícios, um por perfil, mais um educador sem turma -------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('a0000000-0000-4000-8000-000000000001', 'teste+admin@exemplo.invalid', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000002', 'teste+administrativo@exemplo.invalid', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000003', 'teste+recepcao@exemplo.invalid', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000004', 'teste+psicologo@exemplo.invalid', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000005', 'teste+assistente_social@exemplo.invalid', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000006', 'teste+educador@exemplo.invalid', 'authenticated', 'authenticated'),
  ('a0000000-0000-4000-8000-000000000007', 'teste+educador2@exemplo.invalid', 'authenticated', 'authenticated');
insert into public.perfis_acesso (user_id, nome, papel, ativo) values
  ('a0000000-0000-4000-8000-000000000001', 'Teste Coordenação', 'admin', true),
  ('a0000000-0000-4000-8000-000000000002', 'Teste Administrativo', 'administrativo', true),
  ('a0000000-0000-4000-8000-000000000003', 'Teste Recepção', 'recepcao', true),
  ('a0000000-0000-4000-8000-000000000004', 'Teste Psicologia', 'psicologo', true),
  ('a0000000-0000-4000-8000-000000000005', 'Teste Serviço Social', 'assistente_social', true),
  ('a0000000-0000-4000-8000-000000000006', 'Teste Educador', 'educador', true),
  ('a0000000-0000-4000-8000-000000000007', 'Teste Educador sem turma', 'educador', true);

create temp table u (papel text primary key, id uuid not null) on commit drop;
insert into u values
  ('admin', 'a0000000-0000-4000-8000-000000000001'), ('administrativo', 'a0000000-0000-4000-8000-000000000002'),
  ('recepcao', 'a0000000-0000-4000-8000-000000000003'), ('psicologo', 'a0000000-0000-4000-8000-000000000004'),
  ('assistente_social', 'a0000000-0000-4000-8000-000000000005'), ('educador', 'a0000000-0000-4000-8000-000000000006');

-- 2. Dados fictícios (gravados pelo dono das tabelas, sem passar pelo RLS) ----------------------------------------
-- As colunas de autoria (default auth.uid()) ficam com a recepção fictícia.
select set_config('request.jwt.claims', '{"sub": "a0000000-0000-4000-8000-000000000003", "role": "authenticated"}', true);
insert into public.familias (id, bairro) values ('b0000000-0000-4000-8000-000000000001', 'Bairro Teste');
insert into public.pessoas_atendidas (id, familia_id, nome_completo, data_nascimento, forma_entrada, situacao_prioritaria, status) values
  ('b0000000-0000-4000-8000-000000000011', 'b0000000-0000-4000-8000-000000000001', 'Pessoa Teste Um', '2015-03-10', 'Procura espontânea', 'Prioridade teste', 'ativo'),
  ('b0000000-0000-4000-8000-000000000012', 'b0000000-0000-4000-8000-000000000001', 'Pessoa Teste Dois', '2012-07-01', 'Escola', null, 'ativo');
insert into public.catalogo_atividades (id, nome, ativo) values ('b0000000-0000-4000-8000-000000000021', 'Atividade Teste Matriz', true);
insert into public.turmas (id, atividade_id, nome, status, data_inicio) values ('b0000000-0000-4000-8000-000000000022', 'b0000000-0000-4000-8000-000000000021', 'Turma Teste Matriz', 'ativa', current_date - 30);
insert into public.turma_educadores (turma_id, usuario_id) values ('b0000000-0000-4000-8000-000000000022', 'a0000000-0000-4000-8000-000000000006');
insert into public.turma_participantes (turma_id, pessoa_atendida_id) values ('b0000000-0000-4000-8000-000000000022', 'b0000000-0000-4000-8000-000000000011');
insert into public.encontros (id, turma_id, data, status) values ('b0000000-0000-4000-8000-000000000023', 'b0000000-0000-4000-8000-000000000022', current_date, 'realizado');
insert into public.atendimentos (id, pessoa_atendida_id, area, profissional_id, data_hora) values
  ('b0000000-0000-4000-8000-000000000031', 'b0000000-0000-4000-8000-000000000011', 'psicologico', 'a0000000-0000-4000-8000-000000000004', now()),
  ('b0000000-0000-4000-8000-000000000032', 'b0000000-0000-4000-8000-000000000011', 'social', 'a0000000-0000-4000-8000-000000000005', now());
insert into public.atendimento_versoes (atendimento_id, versao, relato, criado_por) values
  ('b0000000-0000-4000-8000-000000000031', 1, 'Relato fictício psicológico', 'a0000000-0000-4000-8000-000000000004'),
  ('b0000000-0000-4000-8000-000000000032', 1, 'Relato fictício social', 'a0000000-0000-4000-8000-000000000005');
insert into public.estoque_categorias (id, nome) values ('b0000000-0000-4000-8000-000000000041', 'Categoria Teste Matriz');
insert into public.estoque_itens (id, nome, categoria_id, unidade) values ('b0000000-0000-4000-8000-000000000042', 'Item Teste Matriz', 'b0000000-0000-4000-8000-000000000041', 'unidade');
insert into public.fin_projetos (id, nome, inicio, fim, situacao) values ('b0000000-0000-4000-8000-000000000051', 'Projeto Teste Matriz', current_date - 10, current_date + 300, 'ativo');
insert into public.parceiros (id, tipo, nome) values ('b0000000-0000-4000-8000-000000000061', 'empresa', 'Parceiro Teste Matriz');
insert into public.pat_categorias (id, nome) values ('b0000000-0000-4000-8000-000000000071', 'Categoria Patrimônio Teste');
insert into public.pat_localizacoes (id, nome) values ('b0000000-0000-4000-8000-000000000072', 'Local Teste Matriz');
insert into public.pat_bens (id, descricao, categoria_id, origem, data_entrada, localizacao_id, situacao) values
  ('b0000000-0000-4000-8000-000000000073', 'Bem Teste Matriz', 'b0000000-0000-4000-8000-000000000071', 'compra', current_date, 'b0000000-0000-4000-8000-000000000072', 'em_uso');
insert into public.cap_campanhas (id, nome, meta, inicio, fim, situacao) values ('b0000000-0000-4000-8000-000000000081', 'Campanha Teste Matriz', 1000, current_date - 5, current_date + 5, 'ativa');

-- 3. Ajudantes temporários ------------------------------------------------------------------------------------------
create temp table resultado (caso text, ok boolean, mensagem text) on commit drop;

create function pg_temp.testar(caso text, usuario uuid, comando text, espera_erro boolean, trecho_mensagem text default null)
returns void language plpgsql as $f$
declare ok boolean; msg text;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', usuario, 'role', case when usuario is null then 'anon' else 'authenticated' end)::text, true);
  if usuario is null then execute 'set local role anon'; else execute 'set local role authenticated'; end if;
  begin
    execute comando;
    execute 'reset role';
    ok := not espera_erro;
  exception when others then
    execute 'reset role';
    ok := espera_erro and (trecho_mensagem is null or sqlerrm ilike '%' || trecho_mensagem || '%');
    msg := sqlerrm;
  end;
  perform set_config('request.jwt.claims', '', true);
  insert into pg_temp.resultado (caso, ok, mensagem) values (caso, ok, msg);
end $f$;

-- Consulta que deve voltar vazia (o RLS esconde) e consulta que deve enxergar o dado fictício.
create function pg_temp.vazio(consulta text) returns text language sql as $f$
  select format('do $v$ begin if (%s) > 0 then raise exception ''vazou''; end if; end $v$', consulta) $f$;
create function pg_temp.ve(consulta text) returns text language sql as $f$
  select format('do $v$ begin if coalesce((%s), 0) = 0 then raise exception ''não enxergou''; end if; end $v$', consulta) $f$;

-- Para cada perfil: quem está em "permitidos" roda cmd_ok sem erro; os demais rodam cmd_negado
-- (com erro contendo "trecho", ou sem erro quando trecho é nulo — consultas que voltam vazias).
create function pg_temp.matriz(caso text, permitidos text[], cmd_ok text, cmd_negado text, trecho text default null)
returns void language plpgsql as $f$
declare r record;
begin
  for r in select * from pg_temp.u order by papel loop
    if r.papel = any (permitidos) then
      perform pg_temp.testar(caso || ' · ' || r.papel || ' (permitido)', r.id, cmd_ok, false);
    else
      perform pg_temp.testar(caso || ' · ' || r.papel || ' (negado)', r.id, cmd_negado, trecho is not null, trecho);
    end if;
  end loop;
end $f$;

-- 4. Matriz -----------------------------------------------------------------------------------------------------------
-- Cadastro
select pg_temp.matriz('cadastro: lê o cadastro completo', array['recepcao', 'psicologo', 'assistente_social'],
  pg_temp.ve($q$select count(*) from public.pessoas_atendidas where id = 'b0000000-0000-4000-8000-000000000011'$q$),
  pg_temp.vazio($q$select count(*) from public.pessoas_atendidas$q$));
select pg_temp.matriz('cadastro: lê famílias', array['recepcao', 'psicologo', 'assistente_social'],
  pg_temp.ve($q$select count(*) from public.familias where id = 'b0000000-0000-4000-8000-000000000001'$q$),
  pg_temp.vazio($q$select count(*) from public.familias$q$));
select pg_temp.matriz('cadastro: contatos (coordenação e administrativo)', array['admin', 'administrativo'],
  $q$select public.listar_contatos_cadastro('', 'ativo', 10, 0)$q$, $q$select public.listar_contatos_cadastro('', 'ativo', 10, 0)$q$, 'não acessa');
select pg_temp.matriz('relatórios cadastrais (totais)', array['admin', 'administrativo', 'psicologo', 'assistente_social'],
  $q$select public.dados_relatorio_cadastral()$q$, $q$select public.dados_relatorio_cadastral()$q$, 'não acessa os relatórios cadastrais');
select pg_temp.matriz('cadastro: envia arquivo ao bucket cadastros-privados', array['recepcao', 'psicologo', 'assistente_social'],
  $q$insert into storage.objects (bucket_id, name) values ('cadastros-privados', 'pessoas/teste-matriz/' || coalesce((select public.papel_atual()), 'x') || '.jpg')$q$,
  $q$insert into storage.objects (bucket_id, name) values ('cadastros-privados', 'pessoas/teste-matriz/' || coalesce((select public.papel_atual()), 'x') || '.jpg')$q$, 'row-level security');

-- Atendimentos (sigilo por área)
select pg_temp.matriz('atendimentos: lê o psicológico', array['psicologo'],
  pg_temp.ve($q$select count(*) from public.atendimentos where id = 'b0000000-0000-4000-8000-000000000031'$q$),
  pg_temp.vazio($q$select count(*) from public.atendimentos where area = 'psicologico'$q$));
select pg_temp.matriz('atendimentos: lê o relato psicológico', array['psicologo'],
  pg_temp.ve($q$select count(*) from public.atendimento_versoes where atendimento_id = 'b0000000-0000-4000-8000-000000000031'$q$),
  pg_temp.vazio($q$select count(*) from public.atendimento_versoes where atendimento_id = 'b0000000-0000-4000-8000-000000000031'$q$));
-- O psicólogo vê data, tipo e profissional dos sociais (a linha), mas nunca o relato social.
select pg_temp.matriz('atendimentos: vê a linha do social', array['assistente_social', 'psicologo'],
  pg_temp.ve($q$select count(*) from public.atendimentos where id = 'b0000000-0000-4000-8000-000000000032'$q$),
  pg_temp.vazio($q$select count(*) from public.atendimentos where area = 'social'$q$));
select pg_temp.matriz('atendimentos: lê o relato social', array['assistente_social'],
  pg_temp.ve($q$select count(*) from public.atendimento_versoes where atendimento_id = 'b0000000-0000-4000-8000-000000000032'$q$),
  pg_temp.vazio($q$select count(*) from public.atendimento_versoes where atendimento_id = 'b0000000-0000-4000-8000-000000000032'$q$));
select pg_temp.matriz('atendimentos: totais sem nomes', array['psicologo', 'assistente_social'],
  $q$select public.relatorio_atendimentos_totais(null, null)$q$, $q$select public.relatorio_atendimentos_totais(null, null)$q$, 'não acessa os totais de atendimentos');

-- Atividades
select pg_temp.matriz('atividades: vê a turma', array['admin', 'administrativo', 'recepcao', 'educador'],
  pg_temp.ve($q$select count(*) from public.turmas where id = 'b0000000-0000-4000-8000-000000000022'$q$),
  pg_temp.vazio($q$select count(*) from public.turmas$q$));
select pg_temp.matriz('atividades: relatório da turma', array['admin', 'administrativo', 'recepcao', 'educador'],
  $q$select public.relatorio_turma('b0000000-0000-4000-8000-000000000022', null, null)$q$,
  $q$select public.relatorio_turma('b0000000-0000-4000-8000-000000000022', null, null)$q$, 'não tem acesso a esta turma');
select pg_temp.matriz('atividades: foto no bucket atividades-privadas', array['admin', 'administrativo', 'recepcao', 'educador'],
  $q$insert into storage.objects (bucket_id, name) values ('atividades-privadas', 'diarios/b0000000-0000-4000-8000-000000000023/' || coalesce((select public.papel_atual()), 'x') || '.jpg')$q$,
  $q$insert into storage.objects (bucket_id, name) values ('atividades-privadas', 'diarios/b0000000-0000-4000-8000-000000000023/' || coalesce((select public.papel_atual()), 'x') || '.jpg')$q$, 'row-level security');
select pg_temp.testar('atividades: educador sem turma não vê a turma', 'a0000000-0000-4000-8000-000000000007',
  pg_temp.vazio($q$select count(*) from public.turmas where id = 'b0000000-0000-4000-8000-000000000022'$q$), false);
select pg_temp.testar('atividades: educador sem turma não abre o relatório', 'a0000000-0000-4000-8000-000000000007',
  $q$select public.relatorio_turma('b0000000-0000-4000-8000-000000000022', null, null)$q$, true, 'não tem acesso a esta turma');

-- Estoque
select pg_temp.matriz('estoque: saldos', array['admin', 'administrativo', 'recepcao'],
  $q$select public.estoque_saldos()$q$, $q$select public.estoque_saldos()$q$, 'não acessa o estoque');
select pg_temp.matriz('estoque: lê itens', array['admin', 'administrativo', 'recepcao'],
  pg_temp.ve($q$select count(*) from public.estoque_itens where id = 'b0000000-0000-4000-8000-000000000042'$q$),
  pg_temp.vazio($q$select count(*) from public.estoque_itens$q$));
select pg_temp.matriz('estoque: cadastra categoria (gestão)', array['admin', 'administrativo'],
  $q$select public.salvar_estoque_categoria(null, 'Categoria matriz ' || (select public.papel_atual()), true)$q$,
  $q$select public.salvar_estoque_categoria(null, 'Categoria matriz negada', true)$q$, '');

-- Financeiro
select pg_temp.matriz('financeiro: painel', array['admin', 'administrativo'],
  $q$select public.fin_painel()$q$, $q$select public.fin_painel()$q$, 'não acessa o financeiro');
select pg_temp.matriz('financeiro: lê projetos', array['admin', 'administrativo'],
  pg_temp.ve($q$select count(*) from public.fin_projetos where id = 'b0000000-0000-4000-8000-000000000051'$q$),
  pg_temp.vazio($q$select count(*) from public.fin_projetos$q$));
select pg_temp.matriz('financeiro: comprovante no bucket financeiro-privado', array['admin', 'administrativo'],
  $q$insert into storage.objects (bucket_id, name) values ('financeiro-privado', 'lancamentos/teste-matriz/' || coalesce((select public.papel_atual()), 'x') || '.pdf')$q$,
  $q$insert into storage.objects (bucket_id, name) values ('financeiro-privado', 'lancamentos/teste-matriz/' || coalesce((select public.papel_atual()), 'x') || '.pdf')$q$, 'row-level security');

-- Parceiros
select pg_temp.matriz('parceiros: lista', array['admin', 'administrativo', 'recepcao'],
  $q$select public.listar_parceiros('{}'::jsonb)$q$, $q$select public.listar_parceiros('{}'::jsonb)$q$, 'não acessa os parceiros');
select pg_temp.matriz('parceiros: lê a tabela', array['admin', 'administrativo', 'recepcao'],
  pg_temp.ve($q$select count(*) from public.parceiros where id = 'b0000000-0000-4000-8000-000000000061'$q$),
  pg_temp.vazio($q$select count(*) from public.parceiros$q$));
select pg_temp.matriz('parceiros: cadastra época (gestão)', array['admin', 'administrativo'],
  $q$select public.salvar_parc_epoca(null, 'Época matriz ' || (select public.papel_atual()), true)$q$,
  $q$select public.salvar_parc_epoca(null, 'Época matriz negada', true)$q$, '');

-- Patrimônio
select pg_temp.matriz('patrimônio: lista de bens', array['admin', 'administrativo'],
  $q$select public.pat_bens_lista('{}'::jsonb)$q$, $q$select public.pat_bens_lista('{}'::jsonb)$q$, 'não acessa o patrimônio');
select pg_temp.matriz('patrimônio: lê bens', array['admin', 'administrativo'],
  pg_temp.ve($q$select count(*) from public.pat_bens where id = 'b0000000-0000-4000-8000-000000000073'$q$),
  pg_temp.vazio($q$select count(*) from public.pat_bens$q$));
select pg_temp.matriz('patrimônio: documento no bucket patrimonio-privado', array['admin', 'administrativo'],
  $q$insert into storage.objects (bucket_id, name) values ('patrimonio-privado', 'bens/teste-matriz/' || coalesce((select public.papel_atual()), 'x') || '.pdf')$q$,
  $q$insert into storage.objects (bucket_id, name) values ('patrimonio-privado', 'bens/teste-matriz/' || coalesce((select public.papel_atual()), 'x') || '.pdf')$q$, 'row-level security');

-- Captação
select pg_temp.matriz('captação: painel', array['admin', 'administrativo'],
  $q$select public.captacao_painel('{}'::jsonb)$q$, $q$select public.captacao_painel('{}'::jsonb)$q$, 'não acessa a captação');
select pg_temp.matriz('captação: lista para a entrada de estoque', array['admin', 'administrativo', 'recepcao'],
  $q$select public.campanhas_resumo()$q$, $q$select public.campanhas_resumo()$q$, '');
select pg_temp.matriz('captação: lê campanhas', array['admin', 'administrativo'],
  pg_temp.ve($q$select count(*) from public.cap_campanhas where id = 'b0000000-0000-4000-8000-000000000081'$q$),
  pg_temp.vazio($q$select count(*) from public.cap_campanhas$q$));

-- Auditoria e usuários
select pg_temp.matriz('auditoria: trilha completa', array['admin'],
  $q$select public.auditoria_listar('{}'::jsonb)$q$, $q$select public.auditoria_listar('{}'::jsonb)$q$, 'Somente a coordenação');
select pg_temp.matriz('auditoria: histórico de um perfil de acesso', array['admin'],
  $q$select public.historico_alteracoes('perfis_acesso', 'a0000000-0000-4000-8000-000000000003')$q$,
  $q$select public.historico_alteracoes('perfis_acesso', 'a0000000-0000-4000-8000-000000000003')$q$, 'não acessa este histórico');
select pg_temp.matriz('auditoria: histórico do financeiro', array['admin', 'administrativo'],
  $q$select public.historico_alteracoes('fin_projetos', 'b0000000-0000-4000-8000-000000000051')$q$,
  $q$select public.historico_alteracoes('fin_projetos', 'b0000000-0000-4000-8000-000000000051')$q$, 'não acessa este histórico');
-- Ninguém lê a tabela auditoria direto (sem grant): sempre erro de permissão.
select pg_temp.matriz('auditoria: leitura direta da tabela', array[]::text[], '', $q$select count(*) from public.auditoria$q$, 'permission denied');
select pg_temp.matriz('usuários: vê os perfis de todos', array['admin'],
  pg_temp.ve($q$select count(*) from public.perfis_acesso where user_id = 'a0000000-0000-4000-8000-000000000007'$q$),
  pg_temp.vazio($q$select count(*) from public.perfis_acesso where user_id = 'a0000000-0000-4000-8000-000000000007'$q$));

-- Painel inicial: cada perfil recebe só os próprios blocos.
select pg_temp.matriz('painel: bloco financeiro', array['admin', 'administrativo'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'financeiro') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'financeiro' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco patrimônio', array['admin', 'administrativo'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'patrimonio') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'patrimonio' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco captação', array['admin', 'administrativo'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'captacao') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'captacao' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco estoque', array['admin', 'administrativo', 'recepcao'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'estoque') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'estoque' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco parceiros', array['admin', 'administrativo', 'recepcao'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'parceiros') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'parceiros' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco atividades', array['admin', 'administrativo', 'recepcao', 'educador'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'atividades') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'atividades' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco cadastros', array['admin', 'administrativo', 'recepcao', 'psicologo', 'assistente_social'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'cadastros') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'cadastros' then raise exception 'vazou'; end if; end $v$$q$);
select pg_temp.matriz('painel: bloco atendimentos', array['psicologo', 'assistente_social'],
  $q$do $v$ begin if not (public.painel_inicial() ? 'atendimentos') then raise exception 'faltou'; end if; end $v$$q$,
  $q$do $v$ begin if public.painel_inicial() ? 'atendimentos' then raise exception 'vazou'; end if; end $v$$q$);

-- Anônimo (sem login): nada.
select pg_temp.testar('anônimo: painel', null, $q$select public.painel_inicial()$q$, true, 'permission denied');
select pg_temp.testar('anônimo: trilha', null, $q$select public.auditoria_listar('{}'::jsonb)$q$, true, 'permission denied');
select pg_temp.testar('anônimo: relatório cadastral', null, $q$select public.dados_relatorio_cadastral()$q$, true, 'permission denied');
select pg_temp.testar('anônimo: fin_painel', null, $q$select public.fin_painel()$q$, true, null);
select pg_temp.testar('anônimo: cadastro', null, $q$select count(*) from public.pessoas_atendidas$q$, true, 'permission denied');

select pg_temp.testar('anônimo: envia pedido de acesso', null, $q$insert into public.solicitacoes_acesso (nome, email, area) values ('Pessoa Teste', 'teste+pedido@exemplo.invalid', 'Recepção')$q$, false);
select pg_temp.testar('anônimo: não lê os pedidos', null, $q$select count(*) from public.solicitacoes_acesso$q$, true, 'permission denied');
select pg_temp.testar('recepção: não faz truncate', 'a0000000-0000-4000-8000-000000000003', $q$truncate public.pessoas_atendidas cascade$q$, true, 'permission denied');

-- 5. Resultado (critério: nenhuma linha com ok = false) ----------------------------------------------------------------
select caso, ok, mensagem from pg_temp.resultado order by ok, caso;

rollback;
