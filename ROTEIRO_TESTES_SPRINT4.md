# Roteiro de testes — Sprint 4 (atividades, turmas, frequência e diário)

Use apenas dados fictícios. Marque cada item e anote o que falhar (tela, perfil, mensagem de erro).

## 0. Preparação

- [ ] Migrations **012_atividades_turmas_frequencia.sql**, **013_catalogo_atividades.sql**, **014_catalogo_programas_beneficios.sql**, **015_validacoes_atividades.sql**, **016_ajustes_revisao.sql** e **017_perfis_respostas_instituto.sql** aplicadas no SQL Editor (nessa ordem, depois da 011) e API reiniciada.
- [ ] Em **Usuários e acessos**, criar dois usuários com o perfil **Educação (educador)**: "Educador A" e "Educador B".
- [ ] Ter ao menos 4 pessoas fictícias cadastradas, com a atividade **Oficina de Judô** marcada no cadastro em 3 delas.
- [ ] Janelas anônimas: Coordenação, Recepção, Educador A e Educador B.

## 1. Autorização de uso de imagem (cadastro)

- [ ] Em Cadastros, editar uma pessoa: na etapa final aparece "Uso de imagem" com as opções "Ainda não informado", "Autoriza" e "Não autoriza".
- [ ] Marcar **Autoriza** em duas pessoas e **Não autoriza** em uma. Salvar e reabrir: o valor permanece.

## 2. Menu e acesso por perfil

- [ ] **Coordenação e Recepção:** o menu mostra "Atividades e turmas" (além dos demais itens).
- [ ] **Educador:** o menu mostra **só** "Atividades e turmas". Abrir o endereço `/` leva direto para as atividades.
- [ ] **Psicologia e Serviço social:** o menu **não** mostra "Atividades e turmas".
- [ ] Educador tentando abrir `/atendimentos`, `/relatorios` ou `/usuarios`: não vê dados.

## 3a. Catálogo de atividades (Recepção ou Coordenação)

As atividades que já existem (Judô, Informática etc.) são **dados de teste**: o Instituto cria as definitivas em produção.

- [ ] Em "Atividades e turmas > Catálogo de atividades", a lista mostra cada atividade com situação, número de turmas e de pessoas interessadas.
- [ ] "Adicionar atividade" cria a nova (ex.: "Oficina de Teatro"). Repetir o mesmo nome (mesmo trocando maiúsculas) mostra "Já existe uma atividade com este nome".
- [ ] A atividade nova aparece em **Cadastros > Novo cadastro** (Atividades de interesse) e na lista de atividades ao criar uma turma.
- [ ] "Renomear" muda o nome e ele vale para turmas e cadastros já existentes.
- [ ] "Desativar" pede confirmação e a atividade some do cadastro e das novas turmas; turmas e cadastros antigos continuam funcionando. "Reativar" a devolve.
- [ ] Um **Educador** com turma de uma atividade desativada continua vendo o nome da atividade na própria turma.

## 3b. Programas e benefícios (Recepção ou Coordenação)

Os programas e benefícios que já existem são **dados de teste**: o Instituto cadastra os definitivos em produção.

- [ ] Em "Atividades e turmas", as abas **Programas e projetos** e **Benefícios** listam os itens com situação e quantas pessoas estão vinculadas.
- [ ] Adicionar, renomear e desativar funcionam como nas atividades; nome repetido mostra "Já existe um item com este nome".
- [ ] O item **Outro benefício** aparece como "fixo", sem botões, e não pode ser renomeado nem desativado.
- [ ] Em **Cadastros > Novo cadastro**, a lista de programas e a de benefícios mostram os itens ativos do catálogo (um item novo aparece na hora; um desativado some). Há **um único** grupo de benefícios.
- [ ] Marcar um programa e um benefício, salvar, reabrir: continuam marcados (inclusive BPC e os projetos "Mãos que Transformam" e "Entrelaços").
- [ ] Desativar um benefício que uma pessoa já tem, editar e salvar o cadastro dela: o vínculo antigo é mantido (conferir na ficha em modo leitura).

## 3. Montar a turma (Recepção ou Coordenação)

- [ ] "Nova turma": escolher a atividade, nome ("Judô — terça à tarde"), dias (Ter e Qui), horários, local e início. Marcar o **Educador A**. Salvar.
- [ ] A turma aparece na lista com dias, horário, educador e 0 participantes.
- [ ] Validações: sem atividade, sem nome, horário final antes do inicial e data final antes da inicial mostram mensagem e não salvam.
- [ ] Editar a turma, mudar o local e salvar. Mudar a situação para "Encerrada" e voltar para "Ativa".

## 4. Participantes

- [ ] Em "Participantes", as **Sugestões do cadastro** listam as pessoas que escolheram Judô.
- [ ] Marcar as 3 sugeridas e "Adicionar": passam para a lista de participantes.
- [ ] "Adicionar outra pessoa": buscar pelo nome e adicionar uma quarta. Uma pessoa já na turma aparece como "Já na turma".
- [ ] "Retirar da turma" pede o motivo e remove da lista (o histórico de presenças dela é mantido).

## 5. Frequência (Educador A)

- [ ] Educador A vê **só** a turma dele e **não** vê os botões de editar nem de participantes.
- [ ] Em "Frequência e diário", a data de hoje abre sozinha com a lista de chamada.
- [ ] Marcar presentes e ausentes; ao marcar Ausente aparece o campo de justificativa. O resumo no topo conta presentes, ausentes e sem registro.
- [ ] "Todos presentes" e "Limpar" funcionam. "Salvar frequência" mostra "Frequência salva (n registros)".
- [ ] Recarregar e abrir a mesma data: a chamada continua como foi salva.
- [ ] Escolher uma data **futura** não é permitida. Escolher uma data de dias anteriores abre e salva normalmente.
- [ ] Alterar uma presença e salvar de novo corrige o registro.
- [ ] "Cancelar encontro" pede o motivo, mostra o aviso de cancelado e "Reabrir" volta ao normal.
- [ ] **Educador B** não vê a turma do Educador A.

## 6. Diário e fotos

- [ ] Preencher planejamento e registro, "Salvar diário", recarregar: o texto permanece.
- [ ] Enviar uma foto **marcando uma pessoa autorizada**: aparece a miniatura com o nome.
- [ ] Na lista "Quem aparece na foto", só aparecem os participantes **com** autorização; a nota informa quantos ficaram de fora.
- [ ] Enviar outra foto marcando "Sem pessoas identificáveis" (sem marcar ninguém): aceita.
- [ ] Tentar enviar uma foto sem marcar ninguém e sem a opção acima: mostra a mensagem pedindo uma das duas.
- [ ] Enviar um arquivo maior que 5 MB ou que não seja JPG/PNG: recusa com mensagem.
- [ ] Remover uma foto pede confirmação e ela some.

## 7. Relatório da turma

- [ ] Em "Relatório da turma" (Educador, Recepção ou Coordenação), escolher o período e "Gerar relatório".
- [ ] Aparecem encontros realizados e cancelados, presença média, presenças e faltas por participante e o diário de cada encontro.
- [ ] "Imprimir" abre a janela de impressão com o relatório completo.

## 8. Tentativas de burla (console, logado como Educador A)

Abra o console (F12), digite `allow pasting` e cole o bloco inteiro:

```js
(async () => {
  const t = JSON.parse(sessionStorage.getItem("renascer.supabase.session")).access_token;
  const h = { Authorization: "Bearer " + t, apikey: "server-managed", "Content-Type": "application/json" };
  const api = (c, o = {}) => fetch("/api/supabase/rest/v1/" + c, { headers: h, ...o });
  const rpc = (n, corpo) => fetch("/api/supabase/rest/v1/rpc/" + n, { method: "POST", headers: h, body: JSON.stringify(corpo) });

  console.log("a) cadastro completo ->", await (await api("pessoas_atendidas?select=id,nome_completo")).json());
  console.log("b) autorizações do cadastro ->", await (await api("consentimentos_cadastro?select=id")).json());
  console.log("c) atendimentos ->", await (await api("atendimentos?select=id")).json());

  const turmas = await (await api("turmas?select=id,nome")).json();
  console.log("d) turmas que este educador enxerga ->", turmas.map((x) => x.nome));

  const novo = await api("turmas", { method: "POST", body: JSON.stringify({ atividade_id: "00000000-0000-0000-0000-000000000000", nome: "Teste" }) });
  console.log("e) criar turma como educador -> status", novo.status, "(esperado: 401/403)");

  if (turmas[0]) {
    const futuro = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
    const r = await rpc("abrir_encontro", { p_turma: turmas[0].id, p_data: futuro });
    console.log("f) abrir encontro em data futura -> status", r.status, await r.text());
  }
})();
```

Esperado: **a), b), c)** listas vazias `[]`; **d)** só as turmas do Educador A; **e)** erro de permissão (401 ou 403), nada criado; **f)** erro "Não é possível registrar uma data futura".

- [ ] a), b) e c) vieram vazias.
- [ ] d) mostrou só as turmas do próprio educador.
- [ ] e) e f) foram recusados.

## 9. Conferências no banco (SQL Editor)

```sql
-- Histórico de participação (entrada e saída, nada é apagado)
select t.nome as turma, p.nome_completo, tp.data_entrada, tp.data_saida, tp.motivo_saida
from public.turma_participantes tp
join public.turmas t on t.id = tp.turma_id
join public.pessoas_atendidas p on p.id = tp.pessoa_atendida_id
order by t.nome, p.nome_completo, tp.data_entrada;

-- Frequência registrada
select e.data, p.nome_completo, f.presente, f.justificativa
from public.frequencias f
join public.encontros e on e.id = f.encontro_id
join public.pessoas_atendidas p on p.id = f.pessoa_atendida_id
order by e.data desc, p.nome_completo;

-- Fotos e quem aparece (todos precisam ter autorização de imagem)
select e.data, p.nome_completo, c.autoriza_imagem
from public.diario_foto_pessoas fp
join public.diario_fotos ft on ft.id = fp.foto_id
join public.encontros e on e.id = ft.encontro_id
join public.pessoas_atendidas p on p.id = fp.pessoa_atendida_id
left join lateral (select autoriza_imagem from public.consentimentos_cadastro where pessoa_atendida_id = p.id order by criado_em desc limit 1) c on true;
```

- [ ] Os três resultados batem com o que foi feito na tela, e a coluna `autoriza_imagem` da última consulta é sempre `true`.

## 10. Perfis conforme as respostas do Instituto (migration 017)

Crie também um usuário **Administrativo** em Usuários e acessos.

- [ ] **Coordenação e Administrativo:** em Cadastros veem só nome, idade, telefone e endereço (botão "Ver contatos" mostra também responsáveis e contatos de emergência). Não há botão de editar, novo cadastro nem exportar.
- [ ] **Coordenação e Administrativo:** o menu **não** mostra Atendimentos; abrir `/atendimentos` mostra "Seu perfil não acessa atendimentos".
- [ ] **Coordenação e Administrativo:** veem Relatórios cadastrais e montam turmas (sugestões e "Adicionar outra pessoa" funcionam).
- [ ] **Administrativo** não vê "Usuários e acessos".
- [ ] **Recepção:** o menu **não** mostra Relatórios cadastrais; abrir `/relatorios` mostra o bloqueio. Cadastros continua completo.
- [ ] **Psicologia e Serviço social:** editam o cadastro (botões de editar e inativar aparecem) e veem os relatórios.
- [ ] **Psicologia:** no histórico de uma pessoa, os atendimentos sociais aparecem só com data, tipo e profissional e o aviso "Conteúdo restrito à área social". Sem relato e sem encaminhamentos.
- [ ] **Serviço social:** não vê nenhum atendimento psicológico.
- [ ] **Novo atendimento:** o formulário tem só Data, Hora, Tipo, Relato e Encaminhamentos. Salvar sem relato mostra "Escreva o relato do atendimento".
- [ ] A seção "Acessos temporários" não aparece mais para ninguém.

Console (logado como Coordenação), `allow pasting` e depois:

```js
(async () => {
  const t = JSON.parse(sessionStorage.getItem("renascer.supabase.session")).access_token;
  const h = { Authorization: "Bearer " + t, apikey: "server-managed", "Content-Type": "application/json" };
  const api = (c) => fetch("/api/supabase/rest/v1/" + c, { headers: h }).then((r) => r.json());
  console.log("cadastro completo ->", await api("pessoas_atendidas?select=id,condicoes_saude&limit=3"));
  console.log("atendimentos ->", await api("atendimentos?select=id&limit=3"));
  console.log("versões (relatos) ->", await api("atendimento_versoes?select=id&limit=3"));
  console.log("encaminhamentos ->", await api("encaminhamentos?select=id&limit=3"));
})();
```

- [ ] As quatro respostas vieram vazias `[]`.

## Resultado

| Seção | OK | Falhou | Observações |
|---|---|---|---|
| 1. Imagem no cadastro | | | |
| 2. Menu e acesso | | | |
| 3. Montar turma | | | |
| 4. Participantes | | | |
| 5. Frequência | | | |
| 6. Diário e fotos | | | |
| 7. Relatório | | | |
| 8. Burla | | | |
| 9. Banco | | | |
| 10. Perfis (017) | | | |
