# LGPD e segurança

## 1. Princípios aplicados
- **Necessidade e minimização**: cada perfil recebe só o que precisa (regras no banco, não só na tela). Relatórios usam totais; exportações levam as colunas mínimas.
- **Sigilo profissional**: atendimentos psicológicos e sociais são lidos só pela profissional da área; a psicologia vê dos sociais apenas data, tipo e profissional.
- **Segurança**: RLS em todas as tabelas, gravações por funções com verificação de permissão, arquivos em buckets privados, HTTPS, chave `service_role` só na API.
- **Rastreabilidade**: trilha de alterações (auditoria), registro de quem abriu e para quem emitiu históricos de atendimento, versões de atendimentos.

## 2. Perfis e sigilo
A matriz completa está no [manual de uso](manual-uso.md#1-perfis-e-o-que-cada-um-acessa). Resumo das regras sensíveis:
- Coordenação e administrativo **não** veem o cadastro completo (só identificação, contato e endereço) nem atendimentos.
- Recepção não vê atendimentos, financeiro, captação, patrimônio nem relatórios; nos parceiros, não vê valores.
- Educador vê só as próprias turmas e participantes; fotos só de quem autorizou uso de imagem.
- Totais de atendimentos: só a profissional e só da própria área.

## 3. Regra de "menos de 3"
Quando um grupo de pessoas tem **1 ou 2** pessoas, a quantidade é trocada por **"menos de 3"** (zero continua zero). Objetivo: evitar que alguém seja identificado por um total pequeno (ex.: "1 pessoa do bairro X com situação Y").
- **Banco**: `contagem_protegida(n)` devolve `{quantidade: null, menos_de_3: true}`. Usada em `relatorio_atendimentos_totais` e no bloco de cadastros do `painel_inicial`.
- **Relatórios cadastrais**: o banco entrega linhas anônimas (sem id, nome ou nascimento; idade em anos e família como código opaco) e a tela aplica a máscara em tabelas, resumo, Excel e impressão, porque os filtros são combinados no navegador.
- **Limite conhecido**: com o total e todos os grupos menos um visíveis, é possível deduzir um grupo por subtração. A regra reduz, mas não elimina, esse risco; não publique relatórios com filtros muito estreitos.

## 4. Exportações (perfil × exportação × colunas)
| Exportação | Perfis | Colunas | Aviso |
|---|---|---|---|
| Cadastros (Excel) | recepção, psicologia, serviço social | Nome, nascimento, escola, bairro, forma de entrada, acompanhamento prioritário (Sim/Não), situação | LGPD |
| Contatos dos cadastros (Excel) | coordenação, administrativo | Nome, situação, telefone, WhatsApp, telefone da família, e-mail, responsáveis (parentesco, nome, telefone), bairro, município | LGPD |
| Relatórios cadastrais (Excel/impressão) | coordenação, administrativo, psicologia, serviço social | Só totais, com "menos de 3" | Nota da regra |
| Totais de atendimentos (Excel/impressão) | psicologia, serviço social (própria área) | Só totais, com "menos de 3" | Sem nomes |
| Atendimentos individuais | — | **Sem exportação** (só emissão de histórico registrada) | — |
| Relatório de turma (Excel/impressão) | coordenação, administrativo, recepção, educador da turma | Participante, presenças, faltas, %; encontros | LGPD |
| Estoque: saldo e movimentações (Excel/impressão) | coordenação, administrativo, recepção | Itens, lotes, movimentos (inclui pessoa nas doações a famílias) | LGPD quando há pessoa |
| Financeiro, parceiros, patrimônio, captação | coordenação, administrativo (parceiros: recepção sem valores) | Conforme cada tela | — |
| Trilha de alterações | coordenação | Data, cadastro, registro, autor, campos alterados | Uso restrito |

Regras de uso: planilhas com dados pessoais ficam em computador do Instituto, não são enviadas por aplicativos pessoais e são apagadas após o uso.

## 5. Buckets
Todos privados (ver [modelo-dados.md](modelo-dados.md#11-buckets-storage-todos-privados)). Não há política de atualização de arquivos; comprovantes e documentos já registrados não podem ser apagados.

## 6. Auditoria
- `auditoria` guarda insert e update (antes e depois) de: contas, centros de custo, categorias e projetos do financeiro; parceiros, contatos e épocas; bens, categorias e locais do patrimônio; campanhas; **perfis de acesso** (025).
- Alterações em `perfis_acesso` feitas pela tela "Usuários e acessos" registram o administrador que fez a mudança.
- Ninguém lê a tabela diretamente; o histórico de um registro sai por `historico_alteracoes` (perfis com acesso ao módulo) e a trilha completa por `auditoria_listar` (só coordenação), na aba **Usuários e acessos → Trilha de alterações**.
- Atendimentos têm trilha própria: versões, acessos ao histórico e emissões.

## 7. Revisão dos grants (025)
Consulta (comentada na migration 025):
```sql
select table_name, string_agg(privilege_type, ', ' order by privilege_type) as privilegios
from information_schema.role_table_grants
where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
group by table_name order by table_name;
```
**Resultado esperado** (depois da 025): só tabelas dos módulos antigos, todas protegidas por RLS:
`acessos_historico` (INSERT), `atendimento_versoes` (INSERT), `atendimentos` (INSERT), `catalogo_atividades`, `catalogo_beneficios`, `catalogo_programas` (DELETE, INSERT, UPDATE), `consentimentos_cadastro` (DELETE, INSERT, UPDATE), `destinos_encaminhamento` (INSERT, UPDATE), `diario_foto_pessoas` (INSERT), `diario_fotos` (DELETE, INSERT), `diarios` (INSERT, UPDATE), `emissoes_historico` (INSERT), `encaminhamento_eventos` (INSERT), `encaminhamentos` (INSERT), `encontros` (INSERT, UPDATE), `estoque_categorias`, `estoque_config`, `estoque_destinos`, `estoque_itens` (INSERT, UPDATE), `familias` (DELETE, INSERT, UPDATE), `frequencias` (INSERT, UPDATE), `perfis_acesso` (DELETE, INSERT, UPDATE — só admin pela RLS), `pessoa_atividade_interesse`, `pessoa_beneficio`, `pessoa_programa_interesse` (DELETE, INSERT, UPDATE), `pessoas_atendidas` (DELETE, INSERT, UPDATE), `responsaveis_familiares` (DELETE, INSERT, UPDATE), `solicitacoes_acesso` (DELETE, INSERT, UPDATE), `tipos_atendimento` (INSERT, UPDATE), `turma_educadores` (DELETE, INSERT), `turma_participantes` (INSERT, UPDATE), `turmas` (INSERT, UPDATE).

Nenhuma tabela das migrations 018 a 025 (estoque_lotes, estoque_movimentos, fin_*, parc*, pat_*, cap_*, auditoria) pode aparecer.

**Endurecimento feito na 025**: o papel anônimo (`anon`) perdeu todos os grants de tabela herdados dos padrões do Supabase (fica só `insert (nome, email, area)` em `solicitacoes_acesso`, usado no pedido de acesso), e ninguém mantém `TRUNCATE`, `REFERENCES` ou `TRIGGER` (o `TRUNCATE` não passa pelo RLS). As funções novas não são executáveis por `anon`.

**Ponto de atenção registrado**: as funções antigas continuam executáveis por `anon` (padrão do Supabase), mas todas conferem o perfil logado e respondem "sem permissão". Revogar em massa exige revisar as políticas que chamam essas funções; fica como melhoria futura.

## 8. Como rodar os testes de permissão
Arquivos em `backend/supabase/testes/`:
- `025_matriz_permissoes.sql`: matriz de todos os módulos (cadastro, atendimentos, atividades, estoque, financeiro, parceiros, patrimônio, captação, auditoria, usuários, painel e buckets) × os 6 perfis, mais o acesso anônimo (256 casos).
- `025_consolidacao.sql`: relatório cadastral minimizado, totais com "menos de 3", trilha dos perfis e painel por perfil.

Como rodar: abra o arquivo inteiro no SQL Editor do Supabase e execute. Cada arquivo roda dentro de `begin; ... rollback;` e cria usuários fictícios `teste+papel@exemplo.invalid`, sem deixar resíduo. **Critério de aprovação**: a consulta final não traz nenhuma linha com `ok = false` (as falhas aparecem primeiro). Padrão do ajudante `pg_temp.testar(caso, usuario, comando, espera_erro, trecho_mensagem)`: troca o usuário em `request.jwt.claims`, assume o papel `authenticated` (ou `anon` quando o usuário é nulo), executa o comando e registra se o resultado foi o esperado.

Rode os dois depois de cada migration nova e antes de cada entrega.

## 9. Responsabilidades do Instituto
- Nomear o encarregado (DPO) e publicar o contato dele.
- Aprovar a política de privacidade e o texto do termo de consentimento (`frontend/app/termo-consentimento.ts`).
- Revisar perfis de acesso a cada mudança de equipe (desativar quem sai no mesmo dia) e conferir a trilha mensalmente.
- Manter a rotina de backup e o procedimento de incidentes ([backup-incidentes.md](backup-incidentes.md)).
