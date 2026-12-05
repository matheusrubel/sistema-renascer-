-- Testes da Sprint 10 (migration 025): relatório cadastral minimizado, totais de atendimentos com "menos de 3",
-- trilha de alterações dos perfis de acesso e painel inicial.
-- Rodar INTEIRO no SQL Editor do Supabase. Tudo acontece dentro de begin ... rollback: nenhum resíduo.
-- Critério: a consulta final não pode trazer nenhuma linha com ok = false.
-- Usa os mesmos usuários, dados fictícios e ajudantes de 025_matriz_permissoes.sql.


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

-- 4. Casos -------------------------------------------------------------------------------------------------------------
-- 4.1 Máscara
select pg_temp.testar('máscara: 0, 1, 2 e 3', 'a0000000-0000-4000-8000-000000000001', $q$do $v$ begin
  if public.contagem_protegida(0) <> '{"quantidade": 0, "menos_de_3": false}'::jsonb
     or public.contagem_protegida(1) <> '{"quantidade": null, "menos_de_3": true}'::jsonb
     or public.contagem_protegida(2) <> '{"quantidade": null, "menos_de_3": true}'::jsonb
     or public.contagem_protegida(3) <> '{"quantidade": 3, "menos_de_3": false}'::jsonb then raise exception 'máscara errada'; end if; end $v$$q$, false);

-- 4.2 Relatório cadastral sem id e sem data de nascimento
select pg_temp.testar('relatório cadastral: sem id e sem data de nascimento; com idade e família', 'a0000000-0000-4000-8000-000000000002', $q$do $v$
declare r jsonb := public.dados_relatorio_cadastral();
begin
  if exists (select 1 from jsonb_array_elements(r) e where e ? 'id' or e ? 'data_nascimento' or e ? 'familia_id') then raise exception 'devolveu identificador'; end if;
  if not exists (select 1 from jsonb_array_elements(r) e where e ->> 'familia' = md5('b0000000-0000-4000-8000-000000000001') and (e ->> 'idade')::int between 0 and 120) then
    raise exception 'faltou idade ou família'; end if;
end $v$$q$, false);

-- 4.3 Totais de atendimentos (período fixo em 2001, só com dados fictícios)
update public.atendimentos set data_hora = '2001-01-15 10:00-03' where id in ('b0000000-0000-4000-8000-000000000031', 'b0000000-0000-4000-8000-000000000032');
insert into public.encaminhamentos (id, atendimento_id, destino_outro, data_encaminhamento, criado_por) values
  ('b0000000-0000-4000-8000-000000000033', 'b0000000-0000-4000-8000-000000000032', 'CRAS fictício', '2001-01-15', 'a0000000-0000-4000-8000-000000000005');
select pg_temp.testar('totais: 1 atendimento psicológico sai como "menos de 3"', 'a0000000-0000-4000-8000-000000000004', $q$do $v$
declare r jsonb := public.relatorio_atendimentos_totais('2001-01-01', '2001-01-31');
begin
  if r ->> 'area' <> 'psicologico' then raise exception 'área errada: %', r; end if;
  if r -> 'total' <> '{"quantidade": null, "menos_de_3": true}'::jsonb then raise exception 'total sem máscara: %', r; end if;
  if r -> 'pessoas_distintas' <> '{"quantidade": null, "menos_de_3": true}'::jsonb then raise exception 'pessoas sem máscara: %', r; end if;
  if r -> 'por_mes' <> '[{"rotulo": "2001-01", "quantidade": null, "menos_de_3": true}]'::jsonb then raise exception 'mês sem máscara: %', r; end if;
  if r::text ilike '%Pessoa Teste%' then raise exception 'devolveu nome'; end if;
end $v$$q$, false);
select pg_temp.testar('totais: assistente social vê o social com encaminhamento mascarado', 'a0000000-0000-4000-8000-000000000005', $q$do $v$
declare r jsonb := public.relatorio_atendimentos_totais('2001-01-01', '2001-01-31');
begin
  if r ->> 'area' <> 'social' or r -> 'total' ->> 'menos_de_3' <> 'true' then raise exception 'social errado: %', r; end if;
  if r -> 'por_situacao_encaminhamento' <> '[{"rotulo": "Encaminhado", "quantidade": null, "menos_de_3": true}]'::jsonb then raise exception 'situação errada: %', r; end if;
end $v$$q$, false);

insert into public.pessoas_atendidas (id, familia_id, nome_completo, data_nascimento, forma_entrada, status, criado_por) values
  ('b0000000-0000-4000-8000-000000000013', null, 'Pessoa Teste Três', '2010-01-01', 'Escola', 'ativo', 'a0000000-0000-4000-8000-000000000003');
insert into public.atendimentos (id, pessoa_atendida_id, area, profissional_id, data_hora) values
  ('b0000000-0000-4000-8000-000000000034', 'b0000000-0000-4000-8000-000000000012', 'psicologico', 'a0000000-0000-4000-8000-000000000004', '2001-01-20 10:00-03'),
  ('b0000000-0000-4000-8000-000000000035', 'b0000000-0000-4000-8000-000000000013', 'psicologico', 'a0000000-0000-4000-8000-000000000004', '2001-02-03 10:00-03');
insert into public.atendimento_versoes (atendimento_id, versao, relato, criado_por) values
  ('b0000000-0000-4000-8000-000000000034', 1, 'Relato fictício', 'a0000000-0000-4000-8000-000000000004'),
  ('b0000000-0000-4000-8000-000000000035', 1, 'Relato fictício', 'a0000000-0000-4000-8000-000000000004');
select pg_temp.testar('totais: 3 atendimentos psicológicos aparecem; o social não entra', 'a0000000-0000-4000-8000-000000000004', $q$do $v$
declare r jsonb := public.relatorio_atendimentos_totais('2001-01-01', '2001-12-31');
begin
  if r -> 'total' <> '{"quantidade": 3, "menos_de_3": false}'::jsonb then raise exception 'total errado: %', r; end if;
  if r -> 'pessoas_distintas' <> '{"quantidade": 3, "menos_de_3": false}'::jsonb then raise exception 'pessoas erradas: %', r; end if;
  if r -> 'por_mes' <> '[{"rotulo": "2001-01", "quantidade": null, "menos_de_3": true}, {"rotulo": "2001-02", "quantidade": null, "menos_de_3": true}]'::jsonb then raise exception 'meses errados: %', r; end if;
  if r -> 'por_tipo' <> '[{"rotulo": "Sem tipo", "quantidade": 3, "menos_de_3": false}]'::jsonb then raise exception 'tipos errados: %', r; end if;
  if r -> 'encaminhamentos' <> '{"quantidade": 0, "menos_de_3": false}'::jsonb then raise exception 'encaminhamento social vazou: %', r; end if;
end $v$$q$, false);
select pg_temp.testar('totais: coordenação recebe 42501', 'a0000000-0000-4000-8000-000000000001',
  $q$select public.relatorio_atendimentos_totais(null, null)$q$, true, 'Seu perfil não acessa os totais de atendimentos.');
select pg_temp.testar('totais: período invertido', 'a0000000-0000-4000-8000-000000000004',
  $q$select public.relatorio_atendimentos_totais('2001-02-01', '2001-01-01')$q$, true, 'O início do período não pode ser depois do fim.');

-- 4.4 Trilha dos perfis de acesso (a API grava com a chave de serviço e informa atualizado_por)
select set_config('request.jwt.claims', '', true);
update public.perfis_acesso set papel = 'recepcao', atualizado_por = 'a0000000-0000-4000-8000-000000000001', atualizado_em = now()
  where user_id = 'a0000000-0000-4000-8000-000000000007';
update public.perfis_acesso set atualizado_em = now() + interval '1 minute' where user_id = 'a0000000-0000-4000-8000-000000000007';
select pg_temp.testar('trilha: mudança de perfil registrada com o autor; sem linha para alteração só de data', 'a0000000-0000-4000-8000-000000000001', $q$do $v$
declare r jsonb := public.auditoria_listar('{"tabela": "perfis_acesso"}'::jsonb); l jsonb;
begin
  select e into l from jsonb_array_elements(r -> 'linhas') e
   where e ->> 'registro_id' = 'a0000000-0000-4000-8000-000000000007' and e ->> 'acao' = 'update';
  if l is null then raise exception 'sem linha de alteração: %', r; end if;
  if l ->> 'usuario' is distinct from 'Teste Coordenação' then raise exception 'autor errado: %', l; end if;
  if l -> 'campos_alterados' <> '[{"campo": "papel", "antes": "educador", "depois": "recepcao"}]'::jsonb then raise exception 'campos errados: %', l; end if;
  if (select count(*) from jsonb_array_elements(r -> 'linhas') e where e ->> 'registro_id' = 'a0000000-0000-4000-8000-000000000007') <> 2 then
    raise exception 'esperava 2 linhas (cadastro e mudança de perfil): %', r; end if;
  if not (r -> 'tabelas') ? 'perfis_acesso' then raise exception 'lista de tabelas sem perfis_acesso'; end if;
end $v$$q$, false);
select pg_temp.testar('trilha: filtro por usuário e período', 'a0000000-0000-4000-8000-000000000001', $q$do $v$
declare r jsonb := public.auditoria_listar(jsonb_build_object('usuario_id', 'a0000000-0000-4000-8000-000000000001', 'de', current_date, 'ate', current_date, 'tabela', 'perfis_acesso'));
begin
  if (r ->> 'total')::int <> 1 then raise exception 'filtro errado: %', r; end if;
end $v$$q$, false);
select pg_temp.testar('trilha: histórico do perfil (admin)', 'a0000000-0000-4000-8000-000000000001', $q$do $v$
begin if jsonb_array_length(public.historico_alteracoes('perfis_acesso', 'a0000000-0000-4000-8000-000000000007')) <> 2 then raise exception 'histórico errado'; end if; end $v$$q$, false);
select pg_temp.testar('trilha: administrativo recebe 42501', 'a0000000-0000-4000-8000-000000000002',
  $q$select public.auditoria_listar('{}'::jsonb)$q$, true, 'Somente a coordenação acessa a trilha de alterações.');
select pg_temp.testar('trilha: data inválida', 'a0000000-0000-4000-8000-000000000001',
  $q$select public.auditoria_listar('{"de": "31/12/2001"}'::jsonb)$q$, true, 'Data inicial inválida.');
select pg_temp.testar('trilha: período invertido', 'a0000000-0000-4000-8000-000000000001',
  $q$select public.auditoria_listar('{"de": "2001-02-01", "ate": "2001-01-01"}'::jsonb)$q$, true, 'O início do período não pode ser depois do fim.');

-- 4.5 Painel inicial
select pg_temp.testar('painel: educador vê só as próprias turmas', 'a0000000-0000-4000-8000-000000000006', $q$do $v$
declare r jsonb := public.painel_inicial();
begin
  if (select array_agg(k order by k) from jsonb_object_keys(r) k) <> array['atividades', 'hoje', 'papel'] then raise exception 'blocos errados: %', r; end if;
  if r -> 'atividades' <> '{"turmas_ativas": 1, "encontros_semana": 1}'::jsonb then raise exception 'contagem errada: %', r; end if;
end $v$$q$, false);
select pg_temp.testar('painel: psicólogo vê cadastros mascarados e os próprios atendimentos do mês', 'a0000000-0000-4000-8000-000000000004', $q$do $v$
declare r jsonb := public.painel_inicial();
begin
  if (select array_agg(k order by k) from jsonb_object_keys(r) k) <> array['atendimentos', 'cadastros', 'hoje', 'papel'] then raise exception 'blocos errados: %', r; end if;
  if not (r -> 'cadastros' -> 'ativos' ? 'menos_de_3') then raise exception 'cadastros sem máscara: %', r; end if;
end $v$$q$, false);
select pg_temp.testar('painel: recepção sem financeiro, patrimônio, captação e atendimentos', 'a0000000-0000-4000-8000-000000000003', $q$do $v$
declare r jsonb := public.painel_inicial();
begin
  if (select array_agg(k order by k) from jsonb_object_keys(r) k) <> array['atividades', 'cadastros', 'estoque', 'hoje', 'papel', 'parceiros'] then raise exception 'blocos errados: %', r; end if;
end $v$$q$, false);
select pg_temp.testar('painel: coordenação vê todos os blocos de gestão', 'a0000000-0000-4000-8000-000000000001', $q$do $v$
declare r jsonb := public.painel_inicial();
begin
  if (select array_agg(k order by k) from jsonb_object_keys(r) k) <> array['atividades', 'cadastros', 'captacao', 'estoque', 'financeiro', 'hoje', 'papel', 'parceiros', 'patrimonio'] then raise exception 'blocos errados: %', r; end if;
  if (r -> 'patrimonio' ->> 'bens_ativos')::int < 1 or (r -> 'captacao' ->> 'campanhas_ativas')::int < 1 or (r -> 'financeiro' ->> 'projetos_ativos')::int < 1 then raise exception 'contagens erradas: %', r; end if;
end $v$$q$, false);

-- 5. Resultado (critério: nenhuma linha com ok = false) ----------------------------------------------------------------
select caso, ok, mensagem from pg_temp.resultado order by ok, caso;

rollback;
