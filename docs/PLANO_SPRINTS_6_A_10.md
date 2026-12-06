# Plano de implementação: Sprints 6 a 10 do Sistema Renascer

Este plano foi feito depois de ler `PLANO_DESENVOLVIMENTO.md` e as migrations 006, 012, 017, 018 e 019. Também li `frontend/src/supabase.ts`, as telas em `frontend/app/estoque/*` e `frontend/app/atividades/*`, e os arquivos `sidebar.tsx`, `app-shell.tsx`, `usuarios/page.tsx`, `relatorios/page.tsx` e `dialogos.tsx`, além de `backend/src/main.ts` (o proxy do Storage aceita PDF, JPEG e PNG até 6 MB, então serve também para os buckets novos). Todas as decisões abaixo já estão tomadas. O agente que for desenvolver não precisa escolher nada.

---

## 0. Regras que valem para todas as sprints

### 0.1 Padrão das migrations
1. **Cabeçalho**: o que a migration faz, "Aplicar no SQL Editor depois da 0NN. É segura para repetir." e a lista das decisões. Usar `create table if not exists`, `create index if not exists`, `drop policy if exists` antes de cada `create policy`, `alter table ... add column if not exists` e `alter table ... drop constraint if exists` antes de `add constraint`.
2. **Funções de permissão** `pode_*()`: `language sql stable security definer set search_path = ''`, com base em `(select public.papel_atual())`. Revogar de `public` e liberar `execute` para `authenticated`.
3. **Tabelas**: `enable row level security`. Depois, `revoke all on ... from anon, authenticated` e `grant select ... to authenticated`, com política de leitura `using ((select public.pode_X()))`. Nenhuma tabela nova recebe insert, update ou delete direto: toda gravação passa por RPC `security definer`.
4. **RPCs de gravação** (`plpgsql security definer set search_path = ''`):
   - A primeira linha sempre confere a permissão e, se negada, dispara `raise exception '...' using errcode = '42501'`.
   - Depois vêm as validações, cada uma com sua mensagem em português: `23514` para validação, `P0002` para registro não encontrado, `23505` para duplicado.
   - **Proibido** usar `exception when check_violation` (ou `when others`) que engula as mensagens da própria função. Esse foi o bug corrigido na 019. O único tratamento permitido é `exception when unique_violation then raise exception 'Já existe ...' using errcode = '23505'`, e só quando a função não dispara nenhum 23505 próprio.
   - Toda função que usa `current_date` leva `set timezone = 'America/Sao_Paulo'`.
5. **Funções de consulta**: `stable security definer`, conferindo a permissão primeiro e devolvendo `jsonb`.
6. **Filtros e dados compostos como `jsonb`** (`p_filtros jsonb`, `p_dados jsonb`, `p_rateios jsonb`, no mesmo padrão de `registrar_frequencia(p_itens jsonb)` e `salvar_cadastro_completo`). Assim, as Sprints 7 e 9 só acrescentam chaves (`parceiro_id`, `campanha_id`) com `create or replace`, sem mudar a assinatura e sem causar ambiguidade de sobrecarga no PostgREST.
7. **Quando uma assinatura com parâmetros posicionais muda** (o caso de `registrar_entrada_estoque` e `estoque_movimentacoes`): `drop function if exists public.f(<assinatura antiga>)` antes do novo `create`, e liberar o `grant` de novo. Nunca deixar duas versões da mesma função convivendo.
8. **Final da migration**: o bloco `do $$ ... foreach f in array [...] revoke ... grant ...` e depois `notify pgrst, 'reload schema';`.
9. **Valores e datas**: dinheiro em `numeric(14,2)` e datas em `date`. Colunas de autoria: `criado_por uuid default auth.uid() references auth.users(id)`, `criado_em timestamptz default now()`, `atualizado_por` e `atualizado_em` (essas duas preenchidas pela RPC).
10. **Formatar R$ nas mensagens**: criar em 020 a função `public.formatar_reais(numeric) returns text immutable`. A sutileza: com locale C, `to_char` com G/D produz `1,234.56`. A troca é feita assim:
    ```sql
    select 'R$ ' || translate(to_char(coalesce($1,0), 'FM999G999G999G990D00'), ',.', '.,');
    ```

### 0.2 Padrão do frontend
- **Página**: o mesmo esqueleto de `estoque/page.tsx`: sessão, `AuthPanel`, aviso de perfil sem acesso, abas `role="tablist"` com o estilo de borda inferior `#332652`, avisos `role="status"` verde e erros `role="alert"` vermelho.
- **Componentes**: modais com `Janela` (importar de `../estoque/comum`, que também exporta `moeda` e `qtd`) e confirmações com `useDialogos().confirmar/perguntar`. Ações de linha usam `BotaoIcone` com `rotulo` (tooltip) e `tom`. Formulários com `form-grade`, `form-acoes`, `btn btn-primario` e `btn btn-secundario`. Datas com `dataBR` e `hojeISO` de `atividades/util`, e textos em HTML de impressão sempre passam por `escapar`. Nada de `confirm`/`prompt` nem controles nativos sem estilo.
- **Camada de dados**: tudo em `frontend/src/supabase.ts`, com o helper interno `rpc()` ou `requisicaoSupabase` para tabelas de cadastro, uma seção comentada por migration e constantes `PAPEIS_*`.
- **Exportação**: novo arquivo compartilhado `frontend/src/exportacao.ts`, criado já na Sprint 6 (ver 10.1). Os módulos novos já nascem com "Exportar Excel" e "Imprimir". A Sprint 10 só adapta as telas antigas.
- **Histórico de alterações**: componente compartilhado `frontend/app/historico-alteracoes.tsx`, um modal que chama `historicoAlteracoes(tabela, id)`. Criado na Sprint 6 e reaproveitado nas Sprints 7 a 9.
- **Roteiro manual**: ao fim de cada sprint, gerar `ROTEIRO_TESTES_SPRINTn.md` na raiz, no formato do Sprint 5. Os testes de banco ficam em `backend/supabase/testes/0NN_*.sql` (formato em 10.5).

### 0.3 Dependências entre migrations (decisão)
- Cada coluna de ligação é criada **na migration que cria a tabela referenciada**, junto com a FK, o check e o índice:
  - **021** cria `parceiros`, `estoque_movimentos.parceiro_id` e `fin_lancamentos.parceiro_id`.
  - **022** cria `pat_bens.projeto_id`, com FK para `fin_projetos` (que já existe desde a 020), e `pat_bens.parceiro_id`, com FK para `parceiros` (que já existe desde a 021).
  - **023** cria `cap_campanhas`, `fin_lancamentos.campanha_id`, `estoque_movimentos.campanha_id` e `estoque_movimentos.valor_estimado`.
- Por isso, a ordem de aplicação é obrigatória: 020, 021, 022, 023, 024.
- As RPCs financeiras usam `jsonb` e não mudam de assinatura. **Mas** a 021 e a 023 precisam dar `create or replace` em `registrar_fin_lancamento`, `estornar_fin_lancamento` (para copiar `parceiro_id` e `campanha_id` no estorno) e `fin_lancamentos_lista`.

---

## SPRINT 6 — Financeiro e projetos (migration `020_financeiro_projetos.sql`)

### 6a) Modelo de dados

**Permissão**: `pode_gerir_financeiro()` devolve verdadeiro para `papel_atual() in ('admin','administrativo')`.

**Trilha de auditoria genérica**, criada aqui e reaproveitada nas Sprints 7 a 10:
- **Tabela `auditoria`**:
  - `id bigint generated always as identity pk`
  - `tabela text not null`
  - `registro_id uuid not null`
  - `acao text check (acao in ('insert','update'))`
  - `antes jsonb`, `depois jsonb`
  - `usuario_id uuid default auth.uid()`
  - `em timestamptz default now()`
  - Índices em `(tabela, registro_id, em desc)` e `(em desc)`.
  - `revoke all` de anon e authenticated, **sem nenhum grant**: só é lida por RPC.
- **Trigger** `registrar_auditoria()` (`security definer`, `after insert or update for each row`): grava `to_jsonb(old)` e `to_jsonb(new)`. Em update, só grava se `to_jsonb(old) is distinct from to_jsonb(new)`.
- **Tabelas auditadas na 020**: `fin_contas`, `fin_centros_custo`, `fin_categorias` e `fin_projetos`. Os lançamentos não precisam, porque já são imutáveis e têm autoria.
- **Helper** `pode_ver_auditoria(p_tabela text)`. A regra é `case` pelo prefixo:
  - `fin_` e `cap_` usam `pode_gerir_financeiro()`;
  - `parc`/`parceiro` usam `pode_gerir_parceiros()`, depois da 021;
  - `pat_` usa `pode_gerir_patrimonio()`, depois da 022;
  - `perfis_acesso` exige `papel_atual()='admin'`, na 024.
  - Na 020 o `case` só tem `fin_`. Ele é recriado em cada migration seguinte.

**Tabelas do financeiro** (prefixo `fin_`):

| Tabela | Colunas e regras |
|---|---|
| `fin_contas` | `id`, `banco text` (2–80), `agencia text` (1–20), `conta text` (1–30), `descricao text` (2–120), `ativo bool default true`, autoria. Único em `(lower(trim(banco)), trim(agencia), trim(conta))`. |
| `fin_centros_custo` | `id`, `nome` (2–80, único por `lower(trim)`), `descricao text`, `ativo`, autoria. |
| `fin_categorias` | `id`, `nome` (2–80), `tipo text check in ('receita','despesa')`, `ativo`, autoria. Único em `(tipo, lower(trim(nome)))`. |
| `fin_projetos` | `id`, `nome` (2–150, único `lower(trim)`), `finalidade text`, `financiador text` (financiador/fonte), `conta_id uuid` FK para `fin_contas` (pode ser nula), `valor_previsto numeric(14,2) not null default 0 check >= 0`, `inicio date not null`, `fim date not null`, `check (fim >= inicio)`, `situacao text not null default 'ativo' check in ('ativo','encerrado','arquivado')`, autoria. Índices em `situacao` e `fim`. |
| `fin_projeto_situacoes` | Histórico imutável: `id`, `projeto_id` FK, `de text`, `para text`, `motivo text not null`, `por uuid default auth.uid()`, `em timestamptz default now()`. |
| `fin_lancamentos` | Detalhado logo abaixo. |
| `fin_rateios` | Detalhado logo abaixo. |
| `fin_comprovantes` | `id`, `lancamento_id` FK, `storage_path text not null unique`, `nome_arquivo text`, `enviado_por default auth.uid()`, `enviado_em`. Imutável. |
| `fin_bazar_vinculos` | `id`, `movimento_id uuid not null` FK para `estoque_movimentos` (`on delete restrict`), `lancamento_id` FK para `fin_lancamentos`, `estornado bool not null default false`. Índice único parcial `on (movimento_id) where not estornado`: é ele que impede lançar duas vezes o mesmo movimento. |

**`fin_lancamentos`**:
- Colunas: `id uuid pk`, `numero bigint generated always as identity unique`, `tipo text check in ('receita','despesa')`, `data date not null`, `descricao text` (2–200), `valor numeric(14,2) not null check (valor <> 0)`, `categoria_id` FK `not null`, `conta_id` FK (pode ser nula), `documento text` (número de NF ou recibo), `observacao text`, `origem text not null default 'manual' check in ('manual','bazar','estorno')`, `estorno_de uuid` FK para `fin_lancamentos`, `motivo_estorno text`, `registrado_por default auth.uid()`, `criado_em`.
- Check do estorno: `(estorno_de is null and valor > 0 and origem <> 'estorno') or (estorno_de is not null and valor < 0 and origem = 'estorno' and nullif(trim(motivo_estorno),'') is not null)`.
- Índice único em `estorno_de where estorno_de is not null`, para garantir um único estorno por lançamento.
- Índices em `(data desc)`, `categoria_id` e `conta_id`.

**`fin_rateios`**:
- Colunas: `id`, `lancamento_id` FK `on delete restrict`, `projeto_id` FK `not null`, `centro_custo_id` FK (pode ser nula), `percentual numeric(7,4)` (nulo no modo "por valor"), `valor numeric(14,2) not null check (valor <> 0)`.
- Índices em `lancamento_id`, `projeto_id` e `centro_custo_id`.
- **Decisão**: todo lançamento tem rateio. A receita tem exatamente um rateio, com 100% para o projeto. Assim, saldo e relatórios usam uma fórmula só.

**Dados iniciais** (de teste; a tela avisa como no estoque):
- **Categorias de receita**: Repasse de termo/convênio, Doação em dinheiro, Bazar, Saldo anterior, Rendimento de aplicação, Outras receitas.
- **Categorias de despesa**: Recursos humanos, Material de consumo, Alimentação, Serviços de terceiros, Tarifas bancárias, Equipamentos, Outras despesas.
- **Centros de custo**: Administrativo, Pedagógico, Social.
- **Não criar** projetos nem contas: a primeira coisa que o Instituto cadastra é o projeto "Recursos próprios". Isso vai no manual.

**Saldo**, regra sutil (os estornos se anulam porque têm valor negativo):
```sql
receitas = sum(r.valor) filter (where l.tipo='receita')
despesas = sum(r.valor) filter (where l.tipo='despesa')
saldo    = receitas - despesas   -- por projeto, via fin_rateios r join fin_lancamentos l
```

### 6b) RPCs, RLS e Storage

**RLS**: leitura de todas as tabelas `fin_*` para `pode_gerir_financeiro()`. Só `grant select`. Nenhuma escrita direta.

**Cadastros** (todos devolvem `uuid`; o `id` nulo cria um registro novo):
- **`salvar_fin_conta(p_id, p_banco, p_agencia, p_conta, p_descricao, p_ativo)`**
  - Sem permissão: "Somente a coordenação e o administrativo acessam o financeiro."
  - Campos vazios: "Informe o banco." / "Informe a agência." / "Informe a conta." / "Informe a descrição da conta."
  - Duplicado: "Já existe esta conta cadastrada."
  - Id inexistente: "Conta não encontrada."
- **`salvar_fin_centro_custo(p_id, p_nome, p_descricao, p_ativo)`**: "Informe o nome do centro de custo." / "Já existe um centro de custo com este nome."
- **`salvar_fin_categoria(p_id, p_nome, p_tipo, p_ativo)`**:
  - "Tipo de categoria inválido."
  - Se mudar o tipo de uma categoria que já tem lançamentos: "Esta categoria já tem lançamentos; o tipo não pode mudar."
- **`salvar_fin_projeto(p_dados jsonb)`**, com as chaves `id, nome, finalidade, financiador, conta_id, valor_previsto, inicio, fim`:
  - Validações: "Informe o nome do projeto." / "Informe o início e o fim da vigência." / "O fim da vigência não pode ser antes do início." / "O valor previsto não pode ser negativo." / "Conta bancária não encontrada ou desativada." / "Já existe um projeto com este nome."
  - Ao editar um projeto `encerrado` ou `arquivado`: "Reabra o projeto para editar."

**Situação do projeto**: `alterar_situacao_fin_projeto(p_projeto uuid, p_situacao text, p_motivo text) returns void`.
- Transições permitidas:
  - ativo → encerrado
  - encerrado → ativo ("reabrir", por exemplo num termo aditivo)
  - encerrado → arquivado
  - arquivado → encerrado ("desarquivar")
- Mensagens: "Informe o motivo." / de ativo direto para arquivado: "Encerre o projeto antes de arquivar." / "Mudança de situação não permitida." / "Projeto não encontrado."
- Cada mudança grava uma linha em `fin_projeto_situacoes`.

**Lançamento**: `registrar_fin_lancamento(p_lancamento jsonb, p_rateios jsonb) returns uuid`.
- Chaves de `p_lancamento`: `tipo, data, descricao, valor, categoria_id, conta_id, documento, observacao, modo ('percentual'|'valor')`. A 021 acrescenta `parceiro_id` e a 023 acrescenta `campanha_id`.
- `p_rateios`: `[{projeto_id, centro_custo_id, percentual}|{projeto_id, centro_custo_id, valor}]`.
- Regras, na ordem, com as mensagens:
  1. Permissão.
  2. "Tipo de lançamento inválido."
  3. "Informe a data." / "A data do lançamento não pode ser futura."
  4. "Informe a descrição."
  5. "Informe um valor maior que zero."
  6. Categoria inexistente, inativa ou de outro tipo: "Escolha uma categoria de receita." / "Escolha uma categoria de despesa."
  7. "Conta bancária não encontrada ou desativada."
  8. Rateio vazio: na receita "Informe o projeto."; na despesa "Distribua a despesa entre ao menos um projeto."
  9. Receita com mais de um item: "A receita vai para um único projeto."
  10. Projeto em cada item: "Projeto não encontrado." / `'O projeto "%s" está encerrado ou arquivado e não recebe lançamentos.'`
  11. Despesa sem centro em alguma parcela: "Informe o centro de custo de cada parcela." / centro inativo: "Centro de custo não encontrado ou desativado."
  12. Par projeto+centro repetido: `'O projeto "%s" aparece repetido no rateio com o mesmo centro de custo.'`
  13. Modo percentual: cada valor maior que 0 e no máximo 100, senão "Cada percentual deve ser maior que zero e no máximo 100."; soma diferente de 100: `'Os percentuais somam %s%%; devem somar 100%%.'`
  14. Modo valor: cada parcela maior que 0, senão "Cada parcela deve ser maior que zero."; soma diferente do total: `'As parcelas somam %s; devem somar o valor total de %s.'` (com `formatar_reais`).
- **Arredondamento no modo percentual**, regra sutil: `valor_i = round(total * pct_i / 100, 2)` para todos menos o último; o último recebe `total - soma_dos_anteriores`. Assim a soma fecha exatamente.
- Na receita, a função grava sozinha um rateio de 100% (o centro de custo é opcional).
- Avisos que ficam só na tela, com confirmação antes de salvar: data fora da vigência do projeto e despesa maior que o saldo.

**Estorno**: `estornar_fin_lancamento(p_lancamento uuid, p_motivo text) returns uuid`.
- Mensagens: "Informe o motivo do estorno." / "Lançamento não encontrado." / "Um estorno não pode ser estornado." / "Este lançamento já foi estornado." (conferir antes e também capturar `unique_violation` com a mesma mensagem) / projeto do rateio fechado: `'Reabra o projeto "%s" para estornar.'`
- Cria o lançamento inverso:
  - mesmo tipo, mesma categoria e mesma conta;
  - `data = current_date`;
  - `descricao = 'Estorno: ' || original` (truncada em 200);
  - `valor = -original`, `origem='estorno'`, `estorno_de = original`, `motivo_estorno`;
  - rateios com os valores negativos de cada parcela.
- Se o original veio do bazar (`origem='bazar'`): `update fin_bazar_vinculos set estornado = true where lancamento_id = original`. Os movimentos voltam a ficar disponíveis para lançar.

**Comprovantes**:
- **`registrar_fin_comprovante(p_lancamento uuid, p_caminho text, p_nome text) returns uuid`**
  - O caminho precisa começar por `'lancamentos/' || p_lancamento || '/'`, senão "Caminho de arquivo inválido."
  - Lançamento inexistente: "Lançamento não encontrado."
  - É permitido anexar a um lançamento já estornado.
- **`comprovante_fin_registrado(p_caminho text) returns boolean`** (`security definer stable`), usado na política de remoção do Storage.

**Consultas**:
- **`fin_painel() returns jsonb`**: `{hoje, projetos:[...]}`. Cada projeto traz:
  - `id, nome, financiador, conta (texto), valor_previsto, inicio, fim, situacao`
  - `receitas, despesas, saldo`
  - `executado_pct = despesas/valor_previsto*100` (nulo se o previsto for 0)
  - `recebido_pct = receitas/valor_previsto*100`
  - `dias_para_fim = fim - hoje`
  - `alerta`:
    - `'termina_em_breve'` quando a situação é ativo, `fim between hoje and hoje+60` e `saldo > 0`;
    - `'vencido_com_saldo'` quando a situação é ativo ou encerrado, `fim < hoje` e `saldo > 0`;
    - nulo nos outros casos.
  - Também vêm os totais gerais.
- **`fin_lancamentos_lista(p_filtros jsonb) returns jsonb`**:
  - Filtros: `de, ate, tipo, projeto_id, centro_custo_id, categoria_id, conta_id, busca` (descrição ou documento) e `incluir_estornos` (padrão true). Mais `parceiro_id` a partir da 021 e `campanha_id` a partir da 023.
  - Cada linha traz:
    - `id, numero, tipo, data, descricao, valor, categoria, conta, documento, observacao, origem`
    - `estorno_de_numero, estornado` (bool), `motivo_estorno`
    - `registrado_por` (`nome_profissional`), `criado_em`
    - `rateios:[{projeto, centro_custo, percentual, valor}]`, `comprovantes:[{id, caminho, nome}]`
    - `valor_no_filtro`: a soma das parcelas que batem com o filtro de projeto ou centro de custo. É o valor certo para a prestação de contas de um projeto só.
  - Ordem: `data desc, numero desc`. Limite de 2000 linhas, com `total` devolvido.
- **`fin_relatorio(p_filtros jsonb) returns jsonb`**:
  - Filtros: `de, ate, projeto_id, centro_custo_id, categoria_id`.
  - Devolve `{por_projeto:[{projeto, receitas, despesas, saldo_periodo}], por_centro:[{centro, despesas, receitas}], por_categoria:[{tipo, categoria, total}], por_mes:[{mes, receitas, despesas}], linhas:[detalhe por parcela: data, numero, tipo, descricao, categoria, projeto, centro, valor_parcela, documento, comprovantes (qtd)]}`.
  - Tudo é calculado sobre `fin_rateios`.
- **`fin_projeto_detalhe(p_projeto uuid) returns jsonb`**: dados do projeto, `situacoes` (histórico), totais por categoria e saldo.
- **`historico_alteracoes(p_tabela text, p_registro uuid) returns jsonb`**:
  - Sem permissão: "Seu perfil não acessa este histórico."
  - Lista `{acao, em, usuario: nome_profissional(usuario_id), campos_alterados:[{campo, antes, depois}]}`. Os campos alterados são calculados pela diferença entre as chaves de `antes` e `depois`, ignorando `atualizado_em` e `atualizado_por`.

**Bazar**:
- **`fin_bazar_pendente() returns jsonb`**: movimentos com `tipo='saida'`, destino do tipo `bazar` e `valor > 0` que não têm vínculo ativo. Campos `{id, data, item, quantidade, unidade, valor, observacao}`, ordenados por data.
- **`lancar_bazar_como_receita(p_movimentos uuid[], p_projeto uuid, p_categoria uuid, p_conta uuid, p_data date, p_descricao text) returns uuid`**:
  - Mensagens: "Escolha ao menos uma venda do bazar." / projeto inativo (a mesma mensagem dos lançamentos).
  - Os movimentos são travados com `select ... for update`.
  - Se algum não for venda de bazar com valor, ou já estiver vinculado: "Alguma venda já foi lançada ou não é do bazar. Atualize a lista."
  - `total = sum(valor)`; a data padrão é `current_date`; a descrição padrão é `'Bazar: vendas de dd/mm/aaaa a dd/mm/aaaa'`.
  - Grava internamente uma receita com `origem='bazar'` (mesma validação de categoria e conta), com rateio de 100% para o projeto, e depois grava os vínculos.
  - `unique_violation` vira "Alguma venda já foi lançada. Atualize a lista."

**Storage**: bucket `financeiro-privado`.
- Configuração: `public=false`, `file_size_limit=5242880`, tipos `application/pdf`, `image/jpeg` e `image/png`, com `on conflict do update` como na 012.
- Caminho: `lancamentos/{lancamento_id}/{uuid}.{ext}`.
- Políticas em `storage.objects`:
  - **select e insert**: `bucket_id='financeiro-privado' and (storage.foldername(name))[1]='lancamentos' and (select public.pode_gerir_financeiro())`;
  - **delete**: a mesma condição mais `and not (select public.comprovante_fin_registrado(name))`. Isso permite limpar o arquivo quando a RPC falha, mas impede apagar um comprovante já registrado;
  - **nenhuma política de update.**

### 6c) Camada de dados (`supabase.ts`, seção "Financeiro e projetos (migration 020)")
- **Constantes**:
  - `PAPEIS_FINANCEIRO = ["admin","administrativo"]`
  - `TIPOS_LANCAMENTO = {receita:"Receita", despesa:"Despesa"}`
  - `SITUACOES_PROJETO = {ativo:"Ativo", encerrado:"Encerrado", arquivado:"Arquivado"}`
  - `BUCKET_FINANCEIRO = "financeiro-privado"`
  - `TIPOS_COMPROVANTE = TIPOS_TERMO`
- **Tipos**: `ContaFin`, `CentroCusto`, `CategoriaFin`, `ProjetoFin` (colunas da tabela), `ProjetoPainel` (com receitas, despesas, saldo, percentuais, dias e alerta), `PainelFin = {hoje; projetos: ProjetoPainel[]}`, `RateioEntrada = {projetoId; centroCustoId: string|null; percentual?: number; valor?: number}`, `NovoLancamento = {tipo; data; descricao; valor; categoriaId; contaId|null; documento; observacao; modo:"percentual"|"valor"; parceiroId?; campanhaId?}`, `LancamentoFin` (o formato da lista), `RelatorioFin`, `VendaBazar`, `Alteracao = {acao; em; usuario; campos_alterados:{campo; antes; depois}[]}`.
- **Funções**:
  - Listagens por REST com `select=*&order=nome.asc`: `listarContasFin(token)`, `listarCentrosCusto(token)`, `listarCategoriasFin(token)`, `listarProjetosFin(token)`.
  - `salvarContaFin(d, token)`, `salvarCentroCusto(id, nome, descricao, ativo, token)`, `salvarCategoriaFin(id, nome, tipo, ativo, token)`, `salvarProjetoFin(d: {id?; nome; finalidade; financiador; contaId; valorPrevisto; inicio; fim}, token)`.
  - `alterarSituacaoProjeto(projetoId, situacao, motivo, token)`.
  - `finPainel(token)`, `finProjetoDetalhe(id, token)`.
  - `registrarLancamento(d: NovoLancamento, rateios: RateioEntrada[], token)`: converte os nomes camelCase para as chaves snake do jsonb.
  - `estornarLancamento(id, motivo, token)`.
  - `listarLancamentos(f: FiltrosFin, token)`, `relatorioFinanceiro(f, token)`.
  - `anexarComprovanteFin(lancamentoId, arquivo, token)`: valida com `validarArquivo(arquivo, TIPOS_COMPROVANTE)`, envia com `enviarArquivo(caminho, arquivo, token, BUCKET_FINANCEIRO)` e registra com a RPC. Se a RPC falhar, chama `removerArquivo`.
  - `baixarComprovanteFin(caminho, token)`, que usa `baixarArquivoCadastro(..., BUCKET_FINANCEIRO)`.
  - `vendasBazarPendentes(token)`, `lancarBazar(d: {movimentos; projetoId; categoriaId; contaId; data; descricao}, token)`.
  - `historicoAlteracoes(tabela, id, token)`.

### 6d) Telas
- **Rota** `/financeiro`. Arquivos em `frontend/app/financeiro/`:
  - `page.tsx`: abas, carregamento dos cadastros e do painel.
  - `painel.tsx`, `lancamentos.tsx` (lista, modal de novo lançamento, estorno e comprovantes), `rateio.tsx` (o editor de parcelas), `projetos.tsx`, `relatorios.tsx`, `cadastros.tsx`, `bazar.tsx`.
  - Também `frontend/app/historico-alteracoes.tsx` e `frontend/src/exportacao.ts`.
- **Acesso**: só `PAPEIS_FINANCEIRO`. Os demais veem "Seu perfil não acessa o financeiro."
- **Abas**: "Painel", "Lançamentos", "Projetos", "Relatórios" e "Contas, centros e categorias".

**Aba Painel**
- Três cards de alerta no estilo do estoque:
  - "Terminam em até 60 dias com saldo" (amarelo), com os nomes;
  - "Vigência encerrada com saldo" (vermelho);
  - "Saldo total dos projetos ativos" (neutro).
- Tabela de projetos ativos e encerrados: nome e financiador; vigência com "faltam N dias" ou "encerrou há N dias"; previsto; recebido; executado; saldo; barra de "executado / previsto" em CSS (div com largura proporcional, como em `RelatorioTabela`); selo de alerta.
- Estado vazio: "Nenhum projeto cadastrado. Cadastre em “Projetos”."

**Aba Lançamentos**
- Filtros: de/até (padrão: mês atual), tipo, projeto, centro, categoria, conta, busca.
- Botões: "Novo lançamento", "Lançar bazar" (mostra a quantidade pendente, por exemplo "Lançar bazar (3)"), "Exportar Excel" e "Imprimir".
- Tabela com nº, data, tipo, descrição e documento, categoria, projetos (resumo do rateio), valor (vermelho para despesa e verde para receita; estornos riscados ou com o selo "estornado") e ações.
- Ações na linha (`BotaoIcone`):
  - "Ver detalhes" (`Eye`): modal com rateio, comprovantes e dados do estorno.
  - "Anexar comprovante" (`Paperclip`).
  - "Estornar" (`Undo2`, `tom="perigo"`, só se não estiver estornado e não for estorno): usa `perguntar` com motivo obrigatório e o texto "O estorno cria um lançamento inverso; o original é mantido."
  - "Baixar comprovante" (`Download`) na lista de comprovantes.
- **Modal "Novo lançamento"**:
  - Campos: tipo (botões segmentados Receita/Despesa), data (`max=hoje`), descrição, valor (`inputMode decimal`, aceita vírgula), categoria (filtrada pelo tipo e ativa), conta (opcional; na receita, pré-preenchida com a conta do projeto), documento, observação e comprovante (input de arquivo opcional, enviado depois de salvar).
  - Na receita: um seletor de projeto (só ativos) e um centro de custo opcional.
  - Na despesa: o `RateioEditor` com um seletor de modo "Por percentual / Por valor"; linhas com projeto, centro e percentual ou valor; "Adicionar parcela" e remover parcela; um rodapé ao vivo "Soma: 70% (faltam 30%)" ou "Soma: R$ 800,00 de R$ 1.000,00", vermelho até fechar. O botão salvar fica desabilitado até fechar a soma.
  - Validações na tela iguais às do banco. A mensagem final vem sempre do banco.
  - Se a data cair fora da vigência de algum projeto: `confirmar` "A data está fora da vigência de X. Registrar mesmo assim?"
- **Modal "Lançar bazar"**:
  - Lista de vendas pendentes com checkbox (todas marcadas), total ao vivo, projeto, categoria (pré-seleciona a que se chama "Bazar", se existir), conta, data e descrição.
  - Sucesso: "Receita de R$ X lançada no projeto Y."
  - Estado vazio: "Nenhuma venda do bazar com valor aguardando lançamento."

**Aba Projetos**
- Lista com filtro de situação (padrão: ativo e encerrado; arquivados num seletor) e o botão "Novo projeto".
- Formulário: nome, finalidade (textarea), financiador/fonte, conta (seletor + "Cadastre contas na aba de cadastros"), valor previsto, início e fim.
- Ações na linha:
  - "Editar" (`Pencil`, só se ativo);
  - "Encerrar" (`Lock`): `perguntar` motivo, com o aviso "O saldo de R$ X permanece registrado; o projeto não recebe novos lançamentos.";
  - "Reabrir" (`LockOpen`);
  - "Arquivar" (`Archive`) e "Desarquivar" (`FolderArchive`);
  - "Histórico" (`Clock`): abre `HistoricoAlteracoes` com a lista de situações;
  - "Prestação de contas" (`FileText`): abre a aba Relatórios filtrada por esse projeto e pelo período da vigência.

**Aba Relatórios**
- Filtros: período, projeto, centro de custo e categoria.
- Seções com checkboxes para incluir ou excluir, como nos relatórios cadastrais: "Resumo por projeto", "Por centro de custo", "Por categoria", "Por mês" e "Lançamentos detalhados".
- "Exportar Excel" gera uma aba por seção. "Imprimir" abre uma janela no padrão de impressão do estoque, com cabeçalho "Instituto de Ação Social Renascer · Prestação de contas", período e filtros.

**Aba Contas, centros e categorias**
- Mesmo layout de `estoque/cadastros.tsx`: aviso de "dados iniciais de teste", e cada item com renomear, ativar/desativar e "Histórico" (`Clock`).
- O formulário de conta usa um modal `Janela`.

**Menu**
- `ItemMenu` ganha `"financeiro"`. Em `ITENS`: `{ id:"financeiro", label:"Financeiro e projetos", href:"/financeiro", icon:<Wallet/>, papeis:["admin","administrativo"] }`, colocado depois de Estoque.
- `ITEM_DA_ROTA["/financeiro"]="financeiro"`.
- Em `usuarios/page.tsx`, atualizar as descrições de Coordenação e Administrativo ("...estoque, financeiro e projetos...").

### 6e) Integrações
- **Bazar**: lê `estoque_movimentos` e `estoque_destinos`, sem copiar. O vínculo fica em `fin_bazar_vinculos`. Atenção: na 018 o valor da venda só fica gravado no **primeiro** movimento quando a saída se divide entre lotes (`case when v_primeiro`). Por isso o filtro é `valor > 0`, e as demais linhas da mesma saída ficam fora, o que está certo.
- Nada muda no estoque.

### 6f) Testes
**Banco** (`backend/supabase/testes/020_financeiro.sql`):
1. Recepção, psicólogo, assistente social e educador: `select` em cada tabela `fin_*` devolve 0 linhas; cada RPC dá erro 42501; upload e download no bucket são negados.
2. Coordenação e administrativo conseguem todas as RPCs.
3. `insert`/`update`/`delete` direto em `fin_lancamentos`, `fin_rateios` e `auditoria` são negados para authenticated, inclusive para admin.
4. Despesa com 60% + 30%: erro "somam 90%". Com 60% + 40%: grava. Os valores das parcelas somam exatamente o total (testar R$ 100,00 dividido em 33,3333% / 33,3333% / 33,3334%).
5. Modo valor com 400 + 500 num total de 1000: erro. Com 400 + 600: grava.
6. Receita com 2 rateios: erro. Categoria de despesa numa receita: erro. Data futura: erro.
7. Projeto encerrado: novo lançamento dá erro; estorno dá erro "Reabra o projeto". Reabrir e repetir: funciona.
8. Estorno: cria valor negativo, o saldo volta ao anterior, um segundo estorno dá erro, estornar um estorno dá erro.
9. Saldo do `fin_painel` = receitas − despesas rateadas. Alerta `termina_em_breve` com `fim = hoje + 30` e saldo maior que 0; nenhum alerta com `fim = hoje + 61`; `vencido_com_saldo` com `fim = hoje - 1`.
10. Arquivar direto de ativo: erro. Encerrado → arquivado → encerrado: funciona, e cada mudança grava em `fin_projeto_situacoes`.
11. Bazar: lança 2 vendas; lançar de novo a mesma dá erro; depois de estornar, a venda volta a `fin_bazar_pendente`.
12. Auditoria: editar o nome de um projeto gera uma linha `update`, e `historico_alteracoes` mostra o campo alterado. Recepção chamando `historico_alteracoes('fin_projetos', id)` recebe 42501.
13. Storage: remover um comprovante já registrado é negado; remover um arquivo enviado e não registrado é permitido.
14. Mensagens: cada validação devolve a frase exata, nunca uma genérica (regressão do bug da 019).

**Tela** (`ROTEIRO_TESTES_SPRINT6.md`):
1. Coordenação cadastra uma conta, o projeto "Projeto Teste A" (vigência terminando em 45 dias, previsto R$ 10.000) e o "Projeto B".
2. Lança uma receita de R$ 5.000 em A.
3. Lança uma despesa de R$ 1.000 com 70% em A/Pedagógico e 30% em B/Administrativo. O painel mostra saldo de R$ 4.300 em A e o alerta amarelo.
4. Anexa um PDF e o baixa. Um arquivo `.docx` mostra "Formato não aceito"; um arquivo de 6 MB mostra "passa de 5 MB".
5. Estorna a despesa com motivo. O saldo volta e a linha aparece como estornada.
6. Faz uma venda de R$ 20 no bazar pelo estoque, usa "Lançar bazar (1)" e o contador vai a zero.
7. Encerra B: o seletor de projeto do lançamento não mostra B. Arquiva e desarquiva B.
8. Relatório de A no período: exporta em Excel e imprime.
9. Recepção não vê o menu; abrir `/financeiro` mostra a mensagem de sem acesso.

### 6g) Cards do Trello
| Card | Entregável por código | Depende do Instituto |
|---|---|---|
| Validar planilhas e regras financeiras | Categorias e centros de teste; roteiro de validação | Planilhas reais, plano de contas, regras de rateio (o centro de custo é obrigatório na despesa? data fora da vigência é permitida?), modelos de prestação de contas exigidos pelos financiadores |
| Modelar projetos, contas e lançamentos | 020 inteira | — |
| Implementar rateios, saldos e alertas | `registrar_fin_lancamento`, `fin_painel`, `RateioEditor`, cards | Confirmar o prazo de 60 dias |
| Criar telas e relatórios financeiros | Abas e `fin_relatorio`, exportação e impressão | Conferir os números com uma planilha real |
| Implementar fechamento e arquivamento de projeto | `alterar_situacao_fin_projeto` e histórico | — |

### 6h) Ordem e riscos
**Ordem**: 020 SQL → teste SQL → `exportacao.ts` e `historico-alteracoes.tsx` → `supabase.ts` → abas Cadastros, Projetos, Lançamentos, Painel, Relatórios, Bazar → menu → roteiro.

**Riscos**:
- Arredondamento do rateio: resolvido pela regra do último item.
- Sobrecarga de funções: evitada com jsonb.
- Concorrência no bazar: `for update` mais o índice único parcial.
- O trigger de auditoria precisa ser `security definer` (`auth.uid()` funciona dentro dele).
- Os helpers de Storage em `supabase.ts` (`enviarArquivo` e `removerArquivo`) são internos: as funções novas ficam no mesmo arquivo.

---

## SPRINT 7 — Doadores e parceiros (migration `021_parceiros_prospeccao.sql`)

### 7a) Modelo
**Permissões**: `pode_gerir_parceiros()` para admin e administrativo; `pode_ver_parceiros()` para admin, administrativo e recepcao.

| Tabela | Colunas e regras |
|---|---|
| `parc_epocas` | `id`, `nome` (2–60, único `lower(trim)`), `ativo`, autoria. Dados iniciais: Páscoa, Dia das Crianças, Natal, Volta às aulas, Outra. |
| `parceiros` | Detalhado logo abaixo. |
| `parceiro_epocas` | `(parceiro_id, epoca_id)` como pk, com FKs. |
| `parceiro_contatos` | `id`, `parceiro_id` FK, `nome` (2–120), `cargo`, `telefone`, `email` (check simples `~ '^[^@\s]+@[^@\s]+$'` quando não for nulo), `principal bool default false`, `ativo bool default true`, autoria. Índice único parcial em `(parceiro_id) where principal and ativo`. |
| `parceiro_interacoes` | `id`, `parceiro_id` FK, `data date not null`, `tipo_contato text check in ('telefone','email','whatsapp','visita','reuniao','evento','outro')`, `resumo text` (2–2000), `etapa_antes text`, `etapa_depois text`, `proximo_contato date`, `responsavel_id uuid default auth.uid()`, `criado_em`. Imutável. Índice em `(parceiro_id, data desc)`. |

**`parceiros`**:
- Colunas: `id`, `tipo text check in ('empresa','pessoa','orgao_publico','outro')`, `nome` (2–150), `documento text` (só dígitos, `check (documento is null or documento ~ '^\d{11}$|^\d{14}$')`, índice único parcial `where documento is not null`), `endereco`, `cidade`, `tipos_doacao text[] not null default '{}'` com `check (tipos_doacao <@ array['alimentos','roupas','dinheiro','servicos','outro'])`, `observacoes`, `ativo bool default true`, `etapa text not null default 'parceiro' check in ('a_contatar','em_contato','proposta_enviada','parceiro','sem_interesse')`, `proximo_contato date`, `responsavel_id uuid` (para quem acompanha a prospecção), autoria.
- Índices em `lower(nome)`, `etapa` e `proximo_contato`.

**Colunas novas** (seguras para repetir):
- `estoque_movimentos.parceiro_id uuid references parceiros(id) on delete restrict`, com o índice e `constraint estoque_mov_parceiro_entrada check (parceiro_id is null or tipo = 'entrada')`.
- `fin_lancamentos.parceiro_id uuid references parceiros(id) on delete restrict`, com o índice e `constraint fin_lanc_parceiro_receita check (parceiro_id is null or tipo = 'receita')`.

**Auditoria**: triggers em `parceiros`, `parceiro_contatos` e `parc_epocas`. Recriar `pode_ver_auditoria` com o ramo de parceiros.

**Dados de teste**: só as épocas. Não criar parceiros.

### 7b) RPCs e RLS
**RLS**: leitura das tabelas de parceiros para `pode_ver_parceiros()`. Só select.

- **`salvar_parc_epoca(p_id, p_nome, p_ativo) returns uuid`**: só gestão.
- **`salvar_parceiro(p_dados jsonb, p_contatos jsonb, p_epocas uuid[]) returns uuid`** (só gestão: "Somente a coordenação e o administrativo editam parceiros.").
  - O documento é normalizado com `regexp_replace(..., '\D', '', 'g')`.
  - Mensagens: "Tipo de parceiro inválido." / "Informe o nome do parceiro." / "CPF deve ter 11 dígitos e CNPJ 14." / "Já existe um parceiro com este CPF/CNPJ." / "Tipo de doação inválido." / "Etapa de prospecção inválida." / "Época não encontrada." / "Parceiro não encontrado."
  - Contatos: `[{id?, nome, cargo, telefone, email, principal}]`. Os que têm id são atualizados; os novos são inseridos; os contatos ativos que ficaram de fora recebem `ativo=false` (nunca são apagados). Mensagens: "Informe o nome de cada contato." / "E-mail do contato inválido." / "Marque só um contato principal."
  - Épocas: as ausentes são removidas de `parceiro_epocas` (é tabela de ligação) e as novas são inseridas.
- **`registrar_interacao_parceiro(p_parceiro, p_data, p_tipo, p_resumo, p_etapa, p_proximo_contato) returns uuid`** (só gestão).
  - Mensagens: "A data não pode ser futura." / "Tipo de contato inválido." / "Escreva o resumo do contato." / "O próximo contato deve ser depois da data da interação." / "Etapa de prospecção inválida."
  - Grava `etapa_antes` e `etapa_depois` e atualiza `parceiros.etapa` (se informada) e `parceiros.proximo_contato`. Um `p_proximo_contato` nulo limpa o campo.
- **`listar_parceiros(p_filtros jsonb) returns jsonb`** (`pode_ver_parceiros`).
  - Filtros: `busca` (nome, documento ou nome de contato), `tipo`, `tipo_doacao`, `epoca_id`, `etapa`, `ativo` ('ativos'|'inativos'|'todos'), `de` e `ate` (parceiros com entrada de estoque ou receita no período).
  - Cada item: `id, nome, tipo, cidade, tipos_doacao, epocas[], etapa, proximo_contato, contato_principal{nome, telefone, email}, ultima_doacao` (maior data entre entradas e receitas), `qtd_entradas`, `total_receitas`.
  - **Sigilo**: `total_receitas` só é preenchido se `pode_gerir_financeiro()`; para a recepção vem nulo.
- **`parceiro_detalhe(p_id) returns jsonb`**: dados, contatos ativos, épocas e interações (com `responsavel` = `nome_profissional`).
- **`historico_parceiro(p_parceiro uuid, p_de date, p_ate date) returns jsonb`**:
  - `{entradas:[{data, item, quantidade, unidade, observacao}]` a partir de `estoque_movimentos where parceiro_id`,
  - `receitas: (só se pode_gerir_financeiro) [{data, numero, descricao, valor, projeto, estornado}]`,
  - `totais:{entradas, receitas_liquidas}}`.
  - É uma consulta, sem copiar dados.
- **`acompanhamento_prospeccao() returns jsonb`** (`pode_ver_parceiros`):
  - Parceiros ativos com etapa a_contatar, em_contato ou proposta_enviada, **ou** com `proximo_contato` preenchido.
  - Ordem: `proximo_contato nulls last, nome`.
  - Situação calculada: `atrasado` (antes de hoje), `hoje`, `semana` (até hoje+7), `futuro` ou `sem_data`. Também vem a última interação (data e resumo, cortado em 140 caracteres).
- **`buscar_parceiros_resumo(p_termo text) returns jsonb`** (`pode_usar_estoque() or pode_gerir_financeiro()`): devolve `[{id, nome, tipo, cidade}]` de parceiros ativos, com no mínimo 2 letras e limite de 20.
- **Opcional (P2)**:
  - `sugerir_entradas_parceiro(p_parceiro)`: entradas com `parceiro_id is null and doador ilike '%'||nome||'%'`.
  - `vincular_entradas_parceiro(p_parceiro uuid, p_movimentos uuid[]) returns integer` (só gestão): atualiza **só** o `parceiro_id` de entradas em que ele é nulo, e grava em `auditoria` (manualmente, com `tabela='estoque_movimentos'`).
- **Recriações**:
  - `drop function if exists public.registrar_entrada_estoque(uuid, numeric, date, date, text, text, text)`. Criar `registrar_entrada_estoque(p_item, p_quantidade, p_validade, p_data, p_origem_tipo, p_doador, p_observacao, p_parceiro uuid default null)` com todas as validações da 019 mais: "Parceiro não encontrado ou desativado." Se o parceiro for informado, `doador` pode ficar vazio.
  - `drop function if exists public.estoque_movimentacoes(date, date, uuid, text, uuid, uuid)` e criar com `p_parceiro uuid default null` a mais. A saída ganha `parceiro_id` e `parceiro` (nome). Na tela, o doador exibido passa a ser `coalesce(parceiro, doador)`.
  - `registrar_fin_lancamento`: ler `parceiro_id`. Mensagens: "O parceiro só é informado em receitas." / "Parceiro não encontrado ou desativado."
  - `estornar_fin_lancamento`: copiar `parceiro_id`.
  - `fin_lancamentos_lista`: filtro e saída de `parceiro`.
  - Liberar de novo os grants de todas.

### 7c) Camada de dados
- **Constantes**:
  - `PAPEIS_PARCEIROS = ["admin","administrativo","recepcao"]`, `PAPEIS_GESTAO_PARCEIROS = ["admin","administrativo"]`
  - `TIPOS_PARCEIRO = {empresa:"Empresa", pessoa:"Pessoa física", orgao_publico:"Órgão público", outro:"Outro"}`
  - `TIPOS_DOACAO = {alimentos:"Alimentos", roupas:"Roupas", dinheiro:"Dinheiro", servicos:"Serviços", outro:"Outro"}`
  - `ETAPAS_PROSPECCAO = {a_contatar:"A contatar", em_contato:"Em contato", proposta_enviada:"Proposta enviada", parceiro:"Parceiro", sem_interesse:"Sem interesse"}`
  - `TIPOS_CONTATO = {telefone:"Telefone", email:"E-mail", whatsapp:"WhatsApp", visita:"Visita", reuniao:"Reunião", evento:"Evento", outro:"Outro"}`
- **Tipos**: `Epoca`, `ContatoParceiro`, `Parceiro` (detalhe), `ParceiroLista`, `InteracaoParceiro`, `HistoricoParceiro`, `ItemAcompanhamento`, `FiltrosParceiros`.
- **Funções**:
  - `listarEpocas(token)` (REST), `salvarEpoca(id, nome, ativo, token)`
  - `listarParceiros(f, token)`, `obterParceiro(id, token)`
  - `salvarParceiro(dados, contatos, epocas, token)`
  - `registrarInteracao(d: {parceiroId; data; tipo; resumo; etapa|null; proximoContato|null}, token)`
  - `historicoParceiro(id, de, ate, token)`, `acompanhamentoProspeccao(token)`, `buscarParceirosResumo(termo, token)`
  - Opcionais: `sugerirEntradasParceiro` e `vincularEntradasParceiro`.
- **Alterações**: `registrarEntradaEstoque` ganha `parceiroId?: string|null` (envia `p_parceiro`); `movimentacoesEstoque` envia `p_parceiro: f.parceiroId || null`; `MovimentoEstoque` ganha `parceiro_id` e `parceiro`; `NovoLancamento.parceiroId` e `LancamentoFin.parceiro`.

### 7d) Telas
- **Rota** `/parceiros`. Arquivos em `frontend/app/parceiros/`: `page.tsx`, `lista.tsx`, `parceiro-form.tsx`, `detalhe.tsx`, `interacao.tsx`, `acompanhamento.tsx`, `epocas.tsx`.
- Navegação por estado `Tela`, como em atividades: lista, formulário ou detalhe.

**Aba Parceiros**
- Filtros: busca, tipo, tipo de doação, época, etapa, ativos/inativos, de/até.
- Botões: "Novo parceiro" (só gestão), "Exportar Excel" e "Imprimir".
- Tabela: nome com o tipo; cidade; tipos de doação em chips; épocas; contato principal (telefone); última doação; etapa em selo; ações.
- Ações: "Ver histórico" (`Eye`); e, só para a gestão, "Editar" (`Pencil`), "Registrar contato" (`PhoneCall`), "Ativar/Desativar" (`Power`/`PowerOff`, com `confirmar`) e "Histórico de alterações" (`Clock`).
- Estado vazio: "Nenhum parceiro cadastrado." (gestão) ou "Nenhum parceiro cadastrado. Peça à coordenação para cadastrar." (recepção).

**Formulário do parceiro** (modal largo ou seção)
- Campos: tipo, nome, CPF/CNPJ (opcional, com máscara visual e só dígitos enviados), endereço, cidade, tipos de doação (checkboxes estilizados), épocas (checkboxes com as épocas ativas), etapa, próximo contato e observações.
- Bloco "Contatos" com linhas editáveis (nome, cargo, telefone, e-mail, rádio "principal") e "Adicionar contato". Remover um contato tira a linha, e o banco a desativa.

**Detalhe**
- Cabeçalho com os dados e os contatos.
- Seções:
  - "Doações recebidas": filtro de período; a tabela de entradas de estoque; a tabela de receitas só para a gestão; totais.
  - "Interações": linha do tempo com data, tipo, resumo, responsável e mudança de etapa.
- Botão "Imprimir ficha do parceiro".

**Modal "Registrar contato"**: data (`max=hoje`), tipo, resumo, nova etapa (opcional; o padrão é a atual) e próximo contato.

**Aba Acompanhamento**
- Lista ordenada pelo próximo contato, agrupada em "Atrasados" (vermelho), "Hoje", "Próximos 7 dias", "Depois" e "Sem data".
- Também tem filtro por etapa e o botão "Registrar contato".
- A recepção vê a lista sem os botões.
- Estado vazio: "Nenhuma prospecção em andamento."

**Aba Épocas** (só gestão): adicionar, renomear e ativar/desativar, como as categorias do estoque.

**Integração no estoque** (`estoque/saldo.tsx`, modal `Entrada`)
- Campo "Parceiro cadastrado (opcional)" com busca por `buscarParceirosResumo` (mesmo padrão da busca de pessoa: lista abaixo do campo e "trocar").
- Quando um parceiro é escolhido, o campo texto "Doador" some e o texto mostra "Doador: {nome}".
- Sem parceiro, o campo texto continua.
- Em `estoque/movimentacoes.tsx`, o detalhe usa `parceiro ?? doador`.

**Integração no financeiro**: no novo lançamento do tipo receita, o mesmo campo "Parceiro (opcional)".

**Menu**: `"parceiros"` com `{label:"Parceiros e doadores", href:"/parceiros", icon:<Handshake/>, papeis:["admin","administrativo","recepcao"]}`, depois de Estoque. Também `ITEM_DA_ROTA["/parceiros"]`. Atualizar a descrição da Recepção em `usuarios/page.tsx` ("...consulta parceiros...").

### 7e) Integrações
- O parceiro é ligado pela FK nas entradas de estoque e nas receitas. O histórico é uma consulta.
- O texto `doador` antigo continua para quem não é cadastrado.
- Recepção: escolhe o parceiro na entrada e não vê nenhum valor financeiro.

### 7f) Testes
**Banco** (`021_parceiros.sql`):
1. Recepção: lê `parceiros` e `parceiro_contatos`; `salvar_parceiro` e `registrar_interacao_parceiro` dão 42501; `historico_parceiro` devolve `receitas` vazio ou nulo; `listar_parceiros` devolve `total_receitas` nulo.
2. Psicólogo, assistente social e educador: 0 linhas e 42501 em tudo.
3. CPF com 10 dígitos: erro. CNPJ duplicado: erro "Já existe um parceiro com este CPF/CNPJ".
4. `tipos_doacao` com 'xyz': erro "Tipo de doação inválido".
5. Dois contatos principais: erro. Remover um contato do JSON: o contato fica com `ativo=false` e não é apagado.
6. Interação com data futura: erro. Próximo contato antes da data: erro. A etapa muda e grava `etapa_antes` e `etapa_depois`.
7. `registrar_entrada_estoque` com parceiro inativo: erro. Com parceiro ativo: grava `parceiro_id`, e o histórico mostra a entrada.
8. Saída de estoque com parceiro_id, feita direto pelo SQL Editor: violação do check. Despesa com parceiro_id: "O parceiro só é informado em receitas."
9. A função antiga `registrar_entrada_estoque` de 7 argumentos não existe mais (`pg_proc`), e a chamada da tela continua funcionando.
10. Estorno de receita com parceiro: o estorno carrega o mesmo `parceiro_id` e o total líquido do histórico vai a 0.
11. `acompanhamento_prospeccao` ordena pelo próximo contato e marca `atrasado`.
12. Filtros de `listar_parceiros` por época, tipo de doação e período.

**Tela** (`ROTEIRO_TESTES_SPRINT7.md`):
1. Coordenação cadastra uma empresa com 2 contatos, as épocas Páscoa e Natal e "Alimentos".
2. Registra uma interação com etapa "Proposta enviada" e próximo contato daqui a 3 dias. Ela aparece em "Próximos 7 dias".
3. A recepção registra no estoque uma entrada escolhendo esse parceiro.
4. A coordenação lança uma receita com o parceiro.
5. O detalhe mostra as duas. A recepção não vê a receita nem os valores.
6. Filtros por época e período. Exportar e imprimir.
7. Psicólogo não vê o menu.

### 7g) Cards do Trello
| Card | Código | Instituto |
|---|---|---|
| Modelar parceiros, contatos e doações | 021 | — |
| Criar cadastro e histórico de parceiros | Telas de lista, formulário e detalhe, mais a integração com estoque e financeiro | — |
| Criar filtros e acompanhamento de prospecção | Filtros e aba Acompanhamento | — |
| Validar cadastro de parceiros e prospecção com a equipe | Roteiro | Confirmar as etapas, os tipos de contato, as épocas reais e se a recepção pode ver contatos e observações |

### 7h) Riscos
- Trocar a assinatura de duas funções do estoque exige atualizar `supabase.ts` no mesmo commit.
- Esquecer de copiar `parceiro_id` no estorno.
- A coluna nova em `estoque_movimentos` fica visível para a recepção pela política existente. Isso é aceitável, porque é só um id.

---

## SPRINT 8 — Inventário patrimonial (migration `022_patrimonio.sql`)

### 8a) Modelo
**Permissão**: `pode_gerir_patrimonio()` para admin e administrativo.

| Tabela | Colunas e regras |
|---|---|
| `pat_categorias`, `pat_localizacoes` | `id`, `nome` (2–80, único), `descricao`, `ativo`, autoria. Dados de teste: categorias Mobiliário, Eletrônicos e informática, Eletrodomésticos, Material esportivo, Instrumentos musicais; localizações Recepção, Sala 1, Cozinha, Almoxarifado. |
| `pat_bens` | Detalhado logo abaixo. |
| `pat_movimentacoes` | Imutável. Detalhado logo abaixo. |
| `pat_documentos` | `id`, `bem_id`, `storage_path unique`, `nome_arquivo`, `enviado_por`, `enviado_em`. |
| `pat_conferencias` | `id`, `localizacao_id`, `data date`, `observacao`, `registrado_por`, `criado_em`. Único em `(localizacao_id, data)`. |
| `pat_conferencia_itens` | `(conferencia_id, bem_id)` como pk, `encontrado bool not null`, `observacao`. |

**`pat_bens`**:
- Colunas:
  - `id`, `numero integer generated always as identity unique` (número de patrimônio; exibido como `String(numero).padStart(5,"0")`);
  - `descricao` (2–200), `categoria_id` `not null`;
  - `origem text check in ('compra','doacao','projeto')`;
  - `projeto_id` FK para `fin_projetos` (pode ser nulo), `parceiro_id` FK para `parceiros` (pode ser nulo), `lancamento_id` FK para `fin_lancamentos` (opcional: a despesa da compra);
  - `valor_referencia numeric(14,2) check >= 0`, `documento_numero text`, `data_entrada date not null`;
  - `localizacao_id not null`, `situacao text not null default 'em_uso' check in ('em_uso','guardado','manutencao','baixado')`;
  - `data_baixa date`, `motivo_baixa text check in ('doacao','descarte','furto_perda','venda','outro')`;
  - `responsavel text`, `observacao`, autoria.
- Checks:
  - `check ((origem='projeto') <= (projeto_id is not null))`: origem projeto exige projeto;
  - `check ((situacao='baixado') = (data_baixa is not null and motivo_baixa is not null))`.
- Índices em categoria, localização, situação e projeto.
- A identidade pode ter lacunas, o que é aceitável e vai documentado.

**`pat_movimentacoes`**:
- Colunas: `id`, `bem_id`, `tipo text check in ('entrada','transferencia','situacao','baixa','reativacao')`, `data date not null`, `localizacao_de`, `localizacao_para`, `situacao_de`, `situacao_para`, `motivo text`, `motivo_baixa`, `responsavel`, `registrado_por`, `criado_em`.
- `check (tipo='entrada' or nullif(trim(motivo),'') is not null)`. Índice em `(bem_id, data, criado_em)`.

**Auditoria**: triggers em `pat_bens`, `pat_categorias` e `pat_localizacoes`. Recriar `pode_ver_auditoria` com o ramo `pat_`.

### 8b) RPCs, RLS e Storage
**RLS**: leitura para `pode_gerir_patrimonio()`. Só select.

**Cadastros**:
- `salvar_pat_categoria(p_id, p_nome, p_ativo)` e `salvar_pat_localizacao(p_id, p_nome, p_descricao, p_ativo)`: o padrão do estoque.

**`salvar_bem(p_dados jsonb) returns uuid`**
- Chaves: `id, descricao, categoria_id, origem, projeto_id, parceiro_id, lancamento_id, valor_referencia, documento_numero, data_entrada, localizacao_id, situacao, responsavel, observacao`.
- Na criação: insere o bem e uma movimentação `entrada` com `localizacao_para` e `situacao_para`.
- Na edição: **não** altera localização nem situação (essas chaves são ignoradas). Bem baixado: "Bem baixado não pode ser editado."
- Mensagens: "Informe a descrição do bem." / "Escolha a categoria." / "Origem inválida." / "Informe o projeto de origem." / "Projeto não encontrado." / "Parceiro não encontrado." / "O lançamento informado não é uma despesa." / "O valor de referência não pode ser negativo." / "Informe a data de entrada." / "A data de entrada não pode ser futura." / "Escolha a localização." / "Situação inicial inválida." (na criação só em_uso, guardado ou manutencao) / "Bem não encontrado."

**`movimentar_bem(p_bem uuid, p_dados jsonb) returns uuid`**
- Chaves: `tipo, data, localizacao_id, situacao, motivo, motivo_baixa, responsavel`. Trava o bem com `for update`.
- Regras gerais: "Informe a data." / "A data não pode ser futura." / `'A data não pode ser anterior à última movimentação (%s).'` / "Informe o motivo."
- Bem baixado: só aceita `reativacao`, senão "Bem baixado: registre a reativação antes de movimentar."
- **transferencia**: precisa de localização ativa diferente da atual ("O bem já está neste local.").
- **situacao**: a nova situação deve ser em_uso, guardado ou manutencao e diferente da atual ("Para baixar o bem use “Baixa”." / "O bem já está nesta situação.").
- **baixa**: `motivo_baixa` válido ("Escolha o motivo da baixa.") e `motivo` em texto. Atualiza `situacao='baixado'`, `data_baixa` e `motivo_baixa`.
- **reativacao**: só se baixado ("Este bem não está baixado."). Exige situação (diferente de baixado) e localização. Limpa `data_baixa` e `motivo_baixa`.
- Atualiza o estado atual do bem e grava a movimentação com os valores de e para.

**Documentos**:
- `registrar_documento_bem(p_bem, p_caminho, p_nome) returns uuid`: o prefixo precisa ser `bens/{bem}/`.
- `documento_bem_registrado(p_caminho)`: helper da política de Storage.

**Consultas**:
- **`pat_bens_lista(p_filtros jsonb)`**:
  - Filtros: `busca` (descrição ou número), `categoria_id`, `localizacao_id`, `situacao` (padrão: todos menos baixado; com a opção 'todas'), `origem`, `projeto_id`, `parceiro_id`, `entrada_de`, `entrada_ate`.
  - Cada item: número, descrição, categoria, origem, projeto, parceiro, valor, data de entrada, localização, situação, responsável, `permanencia_dias` (`coalesce(data_baixa, hoje) - data_entrada`), `ultima_conferencia{data, encontrado}`, `qtd_documentos`.
- **`pat_bem_detalhe(p_bem)`**: bem, movimentações em ordem cronológica, documentos, conferências e `permanencia_por_local`.
  - Regra sutil, `permanencia_por_local`: usar `lead(data) over (order by data, criado_em)` sobre as movimentações que definem um local (entrada, transferência e reativação). Os dias em cada local vão até a próxima mudança de local, a baixa ou hoje.
- **`pat_conferencia_local(p_local uuid, p_data date)`**: bens não baixados daquele local, mais o item da conferência da data (se existir) e a data da última conferência de cada bem.
- **`registrar_conferencia(p_local, p_data, p_observacao, p_itens jsonb [{bem_id, encontrado, observacao}]) returns uuid`**:
  - Faz upsert da conferência daquele local e data e upsert dos itens (é operacional e fica auditado pelo `registrado_por`).
  - Mensagens: "A data não pode ser futura." / `'O bem %s não está neste local.'` / "Marque ao menos um bem."
- **`pat_relatorio(p_filtros jsonb)`**: `{por_categoria, por_origem, por_projeto, por_localizacao, por_situacao}`, cada um com `[{rotulo, quantidade, valor_total}]`, mais a lista dos bens filtrados.

**Storage**: bucket `patrimonio-privado`, com o mesmo formato do financeiro. Caminho `bens/{bem_id}/{uuid}.{ext}`. Políticas de select e insert para `pode_gerir_patrimonio()`; delete só se não estiver registrado; sem update.

### 8c) Camada de dados
- **Constantes**:
  - `PAPEIS_PATRIMONIO = ["admin","administrativo"]`
  - `ORIGENS_BEM = {compra:"Compra", doacao:"Doação", projeto:"Projeto"}`
  - `SITUACOES_BEM = {em_uso:"Em uso", guardado:"Guardado", manutencao:"Em manutenção", baixado:"Baixado"}`
  - `MOTIVOS_BAIXA = {doacao:"Doação", descarte:"Descarte", furto_perda:"Furto/perda", venda:"Venda", outro:"Outro"}`
  - `TIPOS_MOV_BEM` e `BUCKET_PATRIMONIO = "patrimonio-privado"`
- **Tipos**: `CategoriaBem`, `LocalBem`, `BemLista`, `BemDetalhe`, `MovimentacaoBem`, `ConferenciaItem`, `RelatorioPatrimonio`, `FiltrosBens`.
- **Funções**:
  - `listarCategoriasBem`, `listarLocaisBem`, `salvarCategoriaBem`, `salvarLocalBem`
  - `listarBens(f, token)`, `obterBem(id, token)`, `salvarBem(d, token)`
  - `movimentarBem(bemId, d, token)`
  - `anexarDocumentoBem(bemId, arquivo, token)`, `baixarDocumentoBem(caminho, token)`
  - `conferenciaLocal(localId, data, token)`, `registrarConferencia(localId, data, observacao, itens, token)`
  - `relatorioPatrimonio(f, token)`

### 8d) Telas
- **Rota** `/patrimonio`. Arquivos em `frontend/app/patrimonio/`: `page.tsx`, `bens.tsx`, `bem-form.tsx`, `bem-detalhe.tsx`, `movimentar.tsx`, `conferencia.tsx`, `relatorios.tsx`, `cadastros.tsx`.
- **Abas**: "Bens", "Conferência", "Relatórios" e "Categorias e locais".

**Aba Bens**
- Filtros e os botões "Novo bem", "Exportar Excel" e "Imprimir".
- Tabela: nº, descrição, categoria, localização, situação (selo colorido), origem/projeto, valor, entrada e ações.
- Ações: "Ver ficha" (`Eye`); "Editar" (`Pencil`, se não baixado); "Transferir" (`ArrowRightLeft`); "Mudar situação" (`ClipboardCheck`); "Dar baixa" (`PackageX`, `tom perigo`); "Reativar" (`RotateCcw`, se baixado); "Anexar documento" (`Paperclip`); "Histórico de alterações" (`Clock`).

**Formulário do bem**
- Campos: descrição, categoria, origem; projeto (aparece para origem "projeto", opcional para "compra"); parceiro (busca, aparece para "doação"); valor de referência, número da NF/documento, anexo opcional; data de entrada (`max=hoje`); localização e situação inicial (só na criação); responsável e observação.
- Na edição, localização e situação aparecem como texto com a dica "Use Transferir/Mudar situação".

**Modal Movimentar** (um componente com `tipo`): data, novo local ou nova situação ou motivo da baixa, motivo (obrigatório) e responsável. Baixa tem `confirmar` com perigo: "O bem sai do inventário ativo. O histórico é mantido."

**Ficha do bem**: dados; linha do tempo das movimentações; "Tempo no Instituto: N dias" e o tempo por local; documentos com download; conferências; "Imprimir ficha".

**Aba Conferência**
- Escolher local e data (padrão hoje). A lista dos bens tem um seletor "Encontrado / Não encontrado" por linha, os botões "marcar todos como encontrados" e "Salvar conferência", e observação.
- Depois de salvar, os não encontrados aparecem destacados com o atalho "Registrar baixa (furto/perda)".
- Estado vazio: "Nenhum bem neste local."

**Aba Relatórios**
- Seções de totais (quantidade e valor) por categoria, origem, projeto, localização e situação, com seleção de seções, Excel e impressão.
- P2 opcional: "Imprimir etiquetas" com número e descrição.

**Menu**: `"patrimonio"` com `{label:"Patrimônio", href:"/patrimonio", icon:<Archive/>, papeis:["admin","administrativo"]}` e `ITEM_DA_ROTA`.

### 8e) Integrações
- FK para `fin_projetos` (origem projeto) e para `fin_lancamentos` (compra).
- FK para `parceiros` (doação).
- Sem copiar dados: os nomes vêm por junção.

### 8f) Testes
**Banco** (`022_patrimonio.sql`):
1. Recepção e os demais perfis: 0 linhas e 42501. Bucket negado.
2. Criação: número sequencial (o segundo bem é o primeiro + 1) e a movimentação `entrada` gravada.
3. Origem projeto sem projeto: erro. Lançamento que é receita: erro.
4. Editar `situacao` por `salvar_bem` não muda nada.
5. Transferência para o mesmo local: erro. Data anterior à última movimentação: erro.
6. Situação 'baixado' por `tipo='situacao'`: erro. Baixa sem motivo: erro. Depois da baixa, transferir dá erro e editar dá erro. Reativação com motivo funciona.
7. `update` direto em `pat_bens` e `delete` em `pat_movimentacoes`: negados.
8. Conferência de um bem de outro local: erro. Repetir no mesmo dia atualiza sem duplicar.
9. `permanencia_por_local` soma o total de dias.
10. Relatório: os totais batem com a lista.
11. Auditoria: editar a descrição gera histórico.

**Tela** (`ROTEIRO_TESTES_SPRINT8.md`): cadastrar 3 bens (compra com NF anexada, doação de um parceiro, projeto A); transferir; manutenção e volta; conferência da Sala 1 com 1 não encontrado; dar baixa por furto/perda; reativar; relatórios por localização e situação; exportar e imprimir; recepção sem acesso.

### 8g) Cards do Trello
| Card | Código | Instituto |
|---|---|---|
| Modelar bens patrimoniais e movimentações | 022 | — |
| Criar cadastro e consulta do inventário | Abas Bens, ficha e formulário | — |
| Criar filtros e relatórios patrimoniais | Relatórios e conferência | — |
| Validar inventário e definir anexos privados com o Instituto | Bucket pronto | Confirmar se guarda a NF digitalizada, as categorias e locais reais, quem confere e com que frequência, e as planilhas atuais para importação |

### 8h) Riscos
- Datas retroativas fora de ordem: bloqueadas pela regra da última movimentação.
- A identidade não reaproveita números.
- Se o Instituto não quiser anexos, basta esconder o botão; o bucket fica sem uso.

---

## SPRINT 9 — Captação de recursos (migration `023_captacao.sql`) — "a validar com o Instituto"

### 9a) Modelo
**Tabela `cap_campanhas`**:
- Colunas: `id`, `nome` (2–120, único), `descricao`, `meta numeric(14,2) not null check (meta > 0)`, `inicio date not null`, `fim date not null check (fim >= inicio)`, `responsavel text` (decisão: só texto), `situacao text not null default 'ativa' check in ('planejada','ativa','encerrada','cancelada')`, autoria.
- Trigger de auditoria; `pode_ver_auditoria` já cobre `cap_` pelo ramo financeiro.

**Colunas novas**:
- `fin_lancamentos.campanha_id` FK `on delete restrict`, com índice e `check (campanha_id is null or tipo='receita')`.
- `estoque_movimentos.campanha_id` FK, com índice e `check (campanha_id is null or tipo='entrada')`.
- `estoque_movimentos.valor_estimado numeric(12,2) check (valor_estimado is null or (valor_estimado >= 0 and tipo='entrada'))`.

**Acesso**: `pode_gerir_financeiro()` (coordenação e administrativo). Sem dados iniciais.

### 9b) RPCs
- **`salvar_campanha(p_dados jsonb) returns uuid`**: "Informe o nome da campanha." / "A meta deve ser maior que zero." / "Informe o início e o fim." / "O fim não pode ser antes do início." / "Situação inválida." / "Já existe uma campanha com este nome."
- **`campanhas_resumo() returns jsonb`** (`pode_usar_estoque() or pode_gerir_financeiro()`): `[{id, nome, situacao, inicio, fim}]` das campanhas planejadas ou ativas, para os seletores.
- **`captacao_painel(p_filtros jsonb)`** (filtro `situacao`):
  - Por campanha: `meta`, `receitas` (soma de `fin_lancamentos.valor` com `campanha_id`; os estornos se anulam), `itens_estimado` (soma de `valor_estimado` das entradas), `arrecadado = receitas + itens_estimado`, `percentual = round(arrecadado/meta*100, 1)`, `dias_restantes` (`fim - hoje` se `fim >= hoje`, senão nulo) e `qtd_doacoes`.
  - `doadores`: `[{parceiro, receitas, itens_estimado}]`, unindo as duas fontes por `parceiro_id`, mais `sem_parceiro{qtd, valor}`.
- **`campanha_detalhe(p_id)`**: as listas de receitas (data, nº, descrição, valor, parceiro, estornado) e de entradas (data, item, quantidade, valor estimado, parceiro ou doador).
- **Recriações**:
  - `drop function if exists public.registrar_entrada_estoque(uuid, numeric, date, date, text, text, text, uuid)` e criar com `p_campanha uuid default null, p_valor_estimado numeric default null`. Mensagens: "Campanha não encontrada." / "Esta campanha não recebe doações (planejada ou cancelada)." / "O valor estimado não pode ser negativo."
  - `registrar_fin_lancamento`: ler `campanha_id`. "A campanha só é informada em receitas." Aceita campanha ativa ou encerrada (registro atrasado); recusa planejada ou cancelada com a mensagem acima.
  - `estornar_fin_lancamento`: copiar `campanha_id`.
  - `fin_lancamentos_lista`: filtro e saída de `campanha`.
  - `estoque_movimentacoes` e `historico_parceiro`: saída com `campanha` e `valor_estimado` (sem mudar a assinatura, só `create or replace`).

### 9c) Camada de dados
- **Constantes**: `PAPEIS_CAPTACAO = ["admin","administrativo"]` e `SITUACOES_CAMPANHA`.
- **Tipos**: `Campanha`, `CampanhaPainel`, `DetalheCampanha`.
- **Funções**: `listarCampanhas(token)` (REST), `campanhasResumo(token)`, `salvarCampanha(d, token)`, `captacaoPainel(f, token)`, `campanhaDetalhe(id, token)`.
- **Alterações**: `registrarEntradaEstoque` ganha `campanhaId` e `valorEstimado`; `NovoLancamento.campanhaId`.

### 9d) Telas
- **Rota** `/captacao`. Arquivos em `frontend/app/captacao/`: `page.tsx`, `painel.tsx`, `campanha-form.tsx`, `detalhe.tsx`.
- Faixa fixa no topo: "Módulo em validação com o Instituto: indicadores podem mudar."

**Painel**
- Cards por campanha: nome, situação, "R$ X de R$ Y (Z%)", barra de progresso em CSS, "faltam N dias" e o responsável.
- **Gráfico de barras em SVG próprio** (componente `GraficoMetaArrecadado`, sem biblioteca):
  - para cada campanha, uma barra cinza da meta e uma barra roxa `#332652` sobreposta com o arrecadado, dividida em receitas (cheia) e itens estimados (hachurada ou mais clara);
  - rótulos com `moeda`;
  - `role="img"` e `aria-label` descritivo, mais uma tabela equivalente com `sr-only`.
- Lista dos doadores por campanha.
- Botões: "Nova campanha", "Exportar Excel" e "Imprimir".
- Detalhe da campanha: as tabelas de receitas e entradas e "Editar".
- Estado vazio: "Nenhuma campanha cadastrada."

**Integrações nos formulários**
- Entrada do estoque: seletor "Campanha (opcional)" a partir de `campanhasResumo`, e "Valor estimado (R$, opcional)" que aparece quando uma campanha é escolhida. A dica: "usado só no painel de captação".
- Receita no financeiro: seletor "Campanha (opcional)".

**Menu**: `"captacao"` com `{label:"Captação de recursos", href:"/captacao", icon:<Target/>, papeis:["admin","administrativo"]}`.

### 9e) Integrações
- O arrecadado é **calculado** a partir de `fin_lancamentos` e `estoque_movimentos`. Nada é duplicado.
- Doadores vêm de `parceiros`.

### 9f) Testes
**Banco** (`023_captacao.sql`):
1. Permissões: recepção usa `campanhas_resumo` mas recebe 42501 em `captacao_painel` e `salvar_campanha`; os demais perfis recebem 42501.
2. Meta 0: erro. Fim antes do início: erro.
3. Receita de R$ 300 na campanha, mais entrada com valor estimado de R$ 200, numa meta de R$ 1000: arrecadado 500 e 50%.
4. Estornar a receita: arrecadado 200.
5. Despesa com campanha: erro. Saída com `valor_estimado` (direto no SQL): violação do check.
6. Campanha cancelada: a entrada dá erro.
7. Doadores agrupados por parceiro.
8. A função antiga de 8 argumentos foi removida.

**Tela** (`ROTEIRO_TESTES_SPRINT9.md`): criar a "Campanha de Natal (teste)"; a recepção registra a entrada de brinquedos com campanha e R$ 150 estimado; a coordenação lança uma receita de R$ 500 com parceiro e campanha; o painel mostra a barra, o percentual e os dias; estorno; exportar e imprimir.

### 9g) Cards do Trello
| Card | Código | Instituto |
|---|---|---|
| Definir escopo de captação com o Instituto | Documento curto em `docs/captacao-proposta.md` com as definições adotadas | Validar o significado de meta, arrecadado (itens estimados contam?), responsável e situações |
| Implementar campanhas e painel de captação | 023 e telas | Liberação do módulo depois da validação |

### 9h) Riscos
- Mudança de escopo depois da validação. Ficou isolada: a tabela própria e as colunas opcionais.
- O valor estimado é subjetivo: ele aparece separado das receitas.

---

## SPRINT 10 — Consolidação e entrega (migration `024_consolidacao_lgpd.sql`)

### 10.1 Exportação Excel (.xlsx real)
- **Biblioteca escolhida: `exceljs`, versão fixada `4.4.0`.**
- **Instalação** (na raiz, com workspaces): `npm install exceljs@4.4.0 --save-exact -w frontend`. Isso grava `"exceljs": "4.4.0"` em `frontend/package.json` e atualiza o `package-lock.json` da raiz.
- **Por que não SheetJS**: o pacote `xlsx` no npm está parado em 0.18.5, com vulnerabilidades conhecidas e sem correção no registro (poluição de protótipo CVE-2023-30533 e ReDoS CVE-2024-22363). As versões corrigidas só existem como tarball no CDN da SheetJS, fora do npm, o que dificulta auditoria e lockfile. Também pesou que, se a importação de planilhas for implementada no futuro, o parser vai ler arquivos externos.
- **Por que `exceljs`**: grava estilos (cabeçalho em negrito, largura das colunas, formato R$ e data) e tipos reais.
- **Uso**: importação dinâmica dentro de `frontend/src/exportacao.ts` (`const { default: ExcelJS } = await import("exceljs")`). Assim os ~1 MB só carregam ao exportar. Em Next 15 o campo `browser` do pacote aponta para o build do navegador, então não precisa de polyfill. Verificar com `npm run build`.
- **API de `exportacao.ts`**, criada na Sprint 6:
  - `type ColunaPlanilha = {titulo: string; chave: string; tipo?: "texto"|"numero"|"moeda"|"data"|"percentual"; largura?: number}`
  - `baixarXlsx(nomeArquivo: string, abas: {nome: string; colunas: ColunaPlanilha[]; linhas: Record<string, unknown>[]}[], info?: {titulo: string; filtros?: string[]; aviso?: string}): Promise<void>`
    - cria uma aba "Informações" com o título, "Gerado em" e os filtros;
    - quando `aviso` vem preenchido (por exemplo "Contém dados pessoais — uso restrito (LGPD)"), coloca o aviso;
    - datas como `Date` com `numFmt 'dd/mm/yyyy'`, moeda com `'"R$" #,##0.00'`, percentual com `'0.0"%"'`;
    - nome da aba limitado a 31 caracteres e sem `[]:*?/\`;
    - strings gravadas como texto, nunca como fórmula.
  - `baixarCsv(nome, colunas, linhas)`: mantém o BOM, o `;` e a proteção contra `=+@-`. Serve para os modelos de importação.
  - `abrirImpressao(titulo: string, corpoHtml: string)`: extrai a janela, o CSS e o `window.print()` que hoje se repetem em `estoque/movimentacoes.tsx`.
- **Telas a adaptar** (trocar "Exportar CSV" por "Exportar Excel"):
  - Cadastros (`app/page.tsx`): só para quem já exporta hoje, ou seja, os perfis que editam o cadastro; mesmas colunas mínimas e com aviso LGPD;
  - `relatorios/page.tsx`, com a máscara de "menos de 3";
  - `atividades/relatorio.tsx` (relatório de turma e frequência; acrescentar Excel além de imprimir);
  - `estoque/movimentacoes.tsx` e `estoque/saldo.tsx` (nova "Exportar saldo");
  - financeiro, parceiros, patrimônio e captação (já nascem com Excel).
- A lista de contatos da coordenação (`contatos-cadastro.tsx`) **não** ganha exportação. Isso é minimização.

### 10.2 "Menos de 3"
**Frontend**
- Helper `mascararContagem(n: number): string | number` em `exportacao.ts`: devolve `"menos de 3"` quando `1 <= n <= 2`.
- Aplicar em `relatorios/page.tsx`: tabelas, resumo, CSV/XLSX e impressão. Nas linhas mascaradas, a barra não é desenhada e aparece o texto. A nota de rodapé explica a regra.

**Banco, na 024**
- **Minimização de `dados_relatorio_cadastral`**:
  - devolver `idade` (anos inteiros) no lugar de `data_nascimento`;
  - `familia` = `md5(coalesce(familia_id, id)::text)`;
  - **remover `id`**;
  - manter sexo, forma de entrada, motivo, situação prioritária, escola, data de entrada e bairro.
- Ajustar junto `listarDadosRelatorio` em `supabase.ts` e `relatorios/page.tsx`: `faixaEtaria` passa a receber a idade, e a contagem de famílias usa `familia`. Isso tem que ir no mesmo commit.

**Novo `relatorio_atendimentos_totais(p_de date, p_ate date) returns jsonb`**
- Acesso só para `psicologo` e `assistente_social`, e só da própria área: a área vem do papel, com `pode_ler_atendimentos(area)`. Coordenação e outros: 42501 "Seu perfil não acessa os totais de atendimentos."
- Devolve contagens sem nomes: por mês, por tipo e por situação do último evento de encaminhamento, mais `pessoas_distintas` e `total`.
- **Máscara no banco**, regra sutil:
  ```sql
  jsonb_build_object('rotulo', x.rotulo,
    'quantidade', case when x.n between 1 and 2 then null else x.n end,
    'menos_de_3', x.n between 1 and 2)
  ```
- Tela: nova aba "Totais" em `/atendimentos`, com filtro de período, Excel e impressão; mostra "menos de 3" quando `menos_de_3`.

### 10.3 Painel inicial (opcional, P2)
- **RPC `painel_inicial() returns jsonb`**: cada bloco só aparece se a permissão do perfil permitir, conferida com as próprias funções `pode_*`.
  - `cadastros{ativos, prioritarios}`: com totais mascarados para relatórios; a recepção também vê.
  - `atividades{turmas_ativas, encontros_semana}`: o educador vê só as próprias turmas.
  - `estoque{vencidos, a_vencer, abaixo_minimo}`.
  - `financeiro{projetos_ativos, alertas, saldo_total}`.
  - `parceiros{contatos_atrasados, contatos_semana}`.
  - `patrimonio{bens_ativos, em_manutencao, locais_sem_conferencia_90d}`.
  - `captacao{campanhas_ativas, percentual_medio}`.
  - `atendimentos{meus_no_mes}`: profissional, só a própria área.
- **Tela** `/painel` (`frontend/app/painel/page.tsx`) com cards clicáveis que levam ao módulo.
- **Menu**: `"painel"` (`LayoutDashboard`, "Início"), visível a todos os perfis e colocado em primeiro. A rota `/` continua sendo Cadastros, sem mudar redirecionamentos.

### 10.4 LGPD e segurança
- **Auditoria**: a tabela já existe desde a 020. Na 024:
  - trigger em `perfis_acesso`, para registrar quem concedeu ou alterou um perfil;
  - `pode_ver_auditoria('perfis_acesso')` só para admin;
  - `auditoria_listar(p_filtros jsonb)` (só admin; filtros tabela, período e usuário) com nome do usuário e campos alterados.
  - Tela: aba "Trilha de alterações" em `/usuarios`, só admin, com Excel.
- **Correção de rótulo**: `sidebar.tsx`, `ROTULO_PAPEL` não tem `administrativo` (hoje mostra "Equipe"). Acrescentar `administrativo: "Administrativo"`.
- **Revisão dos grants**: a 024 traz uma consulta comentada que lista, em `information_schema.role_table_grants`, as tabelas `public.*` com insert, update ou delete para `authenticated`. O resultado esperado vai documentado em `docs/lgpd-seguranca.md`.
- **Minimização em exportações**: a matriz "perfil × exportação × colunas" fica em `docs/lgpd-seguranca.md`.

### 10.5 Script de teste de permissões (padrão para todos os `backend/supabase/testes/*.sql`)
- Cada arquivo roda inteiro no SQL Editor, dentro de `begin; ... rollback;`, e não deixa resíduo.
- Cria usuários fictícios em `auth.users` (id fixo e e-mail `teste+papel@exemplo.invalid`) e em `perfis_acesso` (um por papel).
- **Helper temporário `pg_temp.testar(caso text, usuario uuid, comando text, espera_erro boolean, trecho_mensagem text default null)`**, regra sutil:
  ```sql
  perform set_config('request.jwt.claims', json_build_object('sub', usuario, 'role','authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute comando;
    execute 'reset role'; ok := not espera_erro;
  exception when others then
    execute 'reset role'; ok := espera_erro and (trecho_mensagem is null or sqlerrm ilike '%'||trecho_mensagem||'%'); msg := sqlerrm;
  end;
  insert into pg_temp.resultado(caso, ok, mensagem) values (...);
  ```
  Para consultas que devem voltar vazias, use `comando` do tipo `do $$ begin if (select count(*) from public.fin_projetos) > 0 then raise exception 'vazou'; end if; end $$`.
- No fim: `select * from pg_temp.resultado order by ok, caso;`, e o critério é zero linhas com `ok = false`.
- **Arquivos**: `020_financeiro.sql`, `021_parceiros.sql`, `022_patrimonio.sql`, `023_captacao.sql` e `024_matriz_permissoes.sql`. Este último é a matriz completa de todos os módulos (cadastro, atendimentos, atividades, estoque, financeiro, parceiros, patrimônio, captação, auditoria, buckets) × os 6 perfis, com o permitido e o negado conforme as regras de sigilo já validadas.

### 10.6 Documentação (em `docs/`)
- `docs/README.md`: índice.
- `docs/publicacao.md`:
  - **Arquitetura**: Next (frontend) com `API_URL` apontando para o Nest (proxy do Supabase), mais o Supabase.
  - **Opções comparadas**, com o aviso "valores de referência de dez/2026, conferir no site":
    - Vercel Hobby (gratuito, mas os termos restringem uso não comercial) ou Pro (~US$ 20/usuário/mês) para o frontend;
    - Render (gratuito, com hibernação depois de 15 min ociosos; Starter ~US$ 7/mês) ou Railway (Hobby ~US$ 5/mês com crédito de uso) para o Nest; ou os dois serviços juntos em Render ou Railway;
    - Supabase Free (500 MB de banco, 1 GB de arquivos, pausa por inatividade, sem backup gerenciado) ou Pro (~US$ 25/mês, com backups diários).
  - **Recomendação**: Supabase Pro em produção, ou Free com rotina própria de `pg_dump`. Frontend e API em Render ou Railway, no plano pago mais barato.
  - **Domínio e HTTPS**: subdomínio do site do Instituto (por exemplo `sistema.<dominio>.org.br`) com CNAME para o host; HTTPS automático do provedor.
  - **Variáveis de ambiente**: frontend `API_URL`; backend `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (só no backend), `WEB_ORIGIN`, `PORT` e `HOST`.
  - **Configuração no Supabase**: Auth Site URL e Redirect URLs (`/alterar-senha`).
  - **Ordem de aplicação** das migrations 001 a 024 e dos buckets.
  - **Primeiro administrador.**
  - **Propriedade**: contas em nome do Instituto.
- `docs/replicacao.md`: nova instância (novo projeto Supabase, migrations, buckets, primeiro admin, logo em `frontend/public/assets`, nome e cores, domínio) e a separação total dos dados.
- `docs/custos-recorrentes.md`: tabela mensal e anual (banco, arquivos, hospedagem, domínio `.org.br` em torno de R$ 40/ano no registro.br, e-mail).
- `docs/manual-uso.md`: um capítulo por módulo e a matriz por perfil (o que cada perfil vê e faz), com passo a passo e as mensagens comuns.
- `docs/modelo-dados.md`: tabelas por módulo, relações principais, funções de permissão e buckets.
- `docs/treinamento.md`: roteiro de sessões por perfil (recepção, técnicas, educadores, coordenação/administrativo), com exercícios em dados fictícios.
- `docs/termo-aceite.md`: modelo com os módulos entregues, os pendentes, os responsáveis e a assinatura.
- `docs/importacao-planilhas.md` e `docs/modelos-importacao/*.csv` (só os cabeçalhos):
  - `cadastros.csv`, `familias_responsaveis.csv`, `estoque_itens_saldo_inicial.csv`, `parceiros.csv`, `parceiro_contatos.csv`, `projetos.csv`, `saldo_inicial_projetos.csv` (lançado como receita na categoria "Saldo anterior"), `bens_patrimoniais.csv`;
  - colunas, formatos (data dd/mm/aaaa, decimal com vírgula), obrigatórios e o procedimento (homologação primeiro, depois conferência por amostra, depois produção).
  - A execução fica pendente do Instituto.
- `docs/lgpd-seguranca.md`: perfis e sigilo, a regra de "menos de 3", exportações, buckets, auditoria e como rodar os testes.
- `docs/backup-incidentes.md`: backups (Pro diário mais `pg_dump` mensal guardado pelo Instituto, junto com a cópia dos buckets), teste de restauração, e o procedimento de incidente (conter, trocar chaves, revisar a auditoria, comunicar o encarregado e a ANPD quando couber, registrar).
- `README.md` reescrito:
  - os módulos implementados (cadastro, atendimentos, atividades, estoque, financeiro, parceiros, patrimônio, captação, painel);
  - as migrations de 001 a 024;
  - os buckets `cadastros-privados`, `atividades-privadas`, `financeiro-privado` e `patrimonio-privado`;
  - os comandos e os links para `docs/`;
  - remover as frases desatualizadas ("módulos fora do escopo", "não envia fotos").

### 10.7 Cards do Trello (Sprint 10)
| Card | Código | Instituto |
|---|---|---|
| Consolidar relatórios e exportação | exceljs, `exportacao.ts`, telas adaptadas, "menos de 3", totais de atendimentos, painel | Conferir as amostras |
| Revisar LGPD, consentimento e segurança | 024, testes, trilha, `lgpd-seguranca.md`, `backup-incidentes.md` | Nomear o encarregado (DPO), aprovar a política e o texto do termo |
| Configurar hospedagem, domínio e propriedade | `publicacao.md` e variáveis | Criar as contas no nome do Instituto, apontar o DNS, escolher o plano e pagar |
| Validar ponta a ponta e conferir relatórios | `ROTEIRO_TESTES_SPRINT10.md` (todos os fluxos × perfis) e `024_matriz_permissoes.sql` | Executar com a equipe e comparar com as planilhas |
| Preparar importação de dados (se necessária) | Modelos e `importacao-planilhas.md` | Planilhas reais, limpeza e aprovação da carga |
| Treinar equipe e entregar documentação | `manual-uso.md` e `treinamento.md` | Agendar e participar |
| Registrar aceite e transição | `termo-aceite.md` | Assinar e definir os responsáveis pela manutenção |
| Documentar replicação e custos recorrentes | `replicacao.md` e `custos-recorrentes.md` | — |

### 10.8 Testes da Sprint 10
- **Banco**:
  - `dados_relatorio_cadastral` não devolve `id` nem `data_nascimento`;
  - `relatorio_atendimentos_totais` para coordenação dá 42501;
  - o psicólogo vê só a área psicológica;
  - grupos de 1 ou 2 vêm com `quantidade` nula e `menos_de_3` verdadeiro;
  - trilha de `perfis_acesso` só para admin;
  - a matriz completa sem falhas.
- **Tela**:
  - cada botão "Exportar Excel" abre um .xlsx válido no Excel e no LibreOffice, com datas e R$ formatados e a aba "Informações";
  - "menos de 3" aparece na tela, no Excel e na impressão;
  - o painel mostra só os blocos do perfil (testar os 6 perfis);
  - o rótulo "Administrativo" aparece na barra lateral;
  - `npm run build` sem erros.

---

## Ordem geral de implementação
1. **Sprint 6**: `exportacao.ts` (já com exceljs, instalado aqui), `historico-alteracoes.tsx`, 020 e o teste, `supabase.ts`, `/financeiro`, menu e roteiro.
2. **Sprint 7**: 021 e o teste (recriar as 2 funções do estoque e as 3 do financeiro), `supabase.ts`, `/parceiros`, os ajustes de Entrada no estoque e de receita no financeiro, roteiro.
3. **Sprint 8**: 022 e o teste, `/patrimonio`, roteiro.
4. **Sprint 9**: 023 e o teste (recriar a entrada do estoque e as funções financeiras), `/captacao`, os ajustes nos formulários, roteiro.
5. **Sprint 10**: adaptar as exportações antigas, "menos de 3" e a 024, os totais de atendimentos, a trilha, o painel (opcional), a matriz de testes, a documentação, o README e o roteiro de ponta a ponta.

**Commits**: um por camada, no padrão do repositório, por exemplo `feat(supabase): financeiro e projetos` e depois `feat(frontend): ...` e `docs: roteiro de testes do Sprint 6`.

## Riscos principais
1. **Mudança de assinatura das funções do estoque nas Sprints 7 e 9.** Sempre `drop` da assinatura antiga e atualização do `supabase.ts` no mesmo commit, para não deixar funções duplicadas nem quebrar a tela.
2. **Estorno sem copiar `parceiro_id` e `campanha_id`.** Recriar `estornar_fin_lancamento` na 021 e na 023; está coberto nos testes.
3. **Voltar a cometer o bug da 019** (um `exception when check_violation` genérico). Validar tudo antes do insert; está coberto pelo teste de mensagem exata.
4. **Fuso horário**: `set timezone = 'America/Sao_Paulo'` em toda função com `current_date`, e no frontend sempre `hojeISO()`.
5. **Storage**: sem política de update, e o delete só vale para arquivo não registrado. Sem isso sobra lixo quando a RPC falha, ou dá para apagar um comprovante.
6. **Sigilo**: a recepção nunca recebe valores financeiros nas consultas de parceiros. Os relatórios de pessoas passam pela máscara de "menos de 3". As exportações seguem a matriz.
7. **Tamanho do pacote**: o exceljs carrega só sob demanda, com `import()` dinâmico.
8. **Dependências do Instituto** (regras de rateio, escopo da captação, anexos do patrimônio, hospedagem): o código é entregue com valores padrão e avisos de "dados de teste" e "a validar", sem bloquear as sprints.

### Arquivos críticos para a implementação
- `C:\Users\Nicolas\Documents\sistema-renascer\backend\supabase\migrations\018_estoque_doacoes.sql` e `019_corrigir_mensagens_estoque.sql`: padrão a seguir e funções que serão recriadas.
- `C:\Users\Nicolas\Documents\sistema-renascer\frontend\src\supabase.ts`: camada de dados; recebe as novas seções e as mudanças de `registrarEntradaEstoque` e `movimentacoesEstoque`.
- `C:\Users\Nicolas\Documents\sistema-renascer\frontend\app\estoque\saldo.tsx` (modal Entrada) e `movimentacoes.tsx`: integração de parceiro e campanha e o padrão de impressão e exportação.
- `C:\Users\Nicolas\Documents\sistema-renascer\frontend\app\sidebar.tsx` e `app-shell.tsx`: menu, `ItemMenu`, `ITEM_DA_ROTA` e a correção do rótulo "administrativo".
- `C:\Users\Nicolas\Documents\sistema-renascer\frontend\app\relatorios\page.tsx`: "menos de 3" e a mudança de contrato de `dados_relatorio_cadastral` (migration 017).
