# Modelo de dados (resumo)

Banco Postgres no Supabase, esquema `public`. Todas as tabelas têm RLS ativo. As tabelas criadas a partir da migration 018 só aceitam gravação por funções (`security definer`), nunca por insert/update/delete direto. Colunas de autoria comuns: `criado_por`, `criado_em`, `atualizado_por`, `atualizado_em`. Valores em `numeric(14,2)`; datas em `date`.

Notação: `tabela.coluna → tabela_referenciada`. Os usuários ficam em `auth.users` (Supabase Auth).

## 1. Acesso e auditoria (001, 003, 008, 020, 025)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `perfis_acesso` | Perfil de cada usuário (`papel`: admin, administrativo, recepcao, psicologo, assistente_social, educador; `ativo`) | `user_id → auth.users` (chave) |
| `solicitacoes_acesso` | Pedidos de acesso feitos na tela de entrada (pendente, aprovada, recusada) | — |
| `auditoria` | Trilha de alterações (insert/update, antes e depois em jsonb, usuário e data) dos cadastros de gestão e de `perfis_acesso` | `registro_id` aponta para o registro auditado |

## 2. Cadastro (001, 002, 005, 006, 013, 014, 017)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `familias` | Endereço, domicílio, telefone, despesas, CadÚnico | — |
| `pessoas_atendidas` | Ficha da pessoa (identificação, escola, saúde, trabalho, acompanhamento, `status` ativo/inativo, foto) | `familia_id → familias` |
| `responsaveis_familiares` | Mãe, pai e outros responsáveis | `familia_id → familias`, `pessoa_atendida_id → pessoas_atendidas` |
| `consentimentos_cadastro` | Termo de consentimento (versão, assinado, documento, autorização de imagem) | `pessoa_atendida_id → pessoas_atendidas` |
| `catalogo_beneficios`, `catalogo_atividades`, `catalogo_programas` | Catálogos gerenciáveis | — |
| `pessoa_beneficio`, `pessoa_atividade_interesse`, `pessoa_programa_interesse` | Vínculos da pessoa com os catálogos | pessoa → `pessoas_atendidas`; item → catálogo |

## 3. Atendimentos (007, 011, 017)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `atendimentos` | Área (social ou psicológico), profissional, data e tipo | `pessoa_atendida_id → pessoas_atendidas`, `tipo_id → tipos_atendimento` |
| `atendimento_versoes` | Relato, motivo e combinados; cada correção é uma versão nova | `atendimento_id → atendimentos` |
| `encaminhamentos` | Destino e data | `atendimento_id → atendimentos`, `destino_id → destinos_encaminhamento` |
| `encaminhamento_eventos` | Situação (encaminhado, em andamento, concluído, sem retorno) e retorno | `encaminhamento_id → encaminhamentos` |
| `acessos_historico` | Quem abriu o histórico de quem | `pessoa_atendida_id → pessoas_atendidas` |
| `emissoes_historico` | Para quem o histórico foi emitido | `pessoa_atendida_id → pessoas_atendidas` |
| `acessos_temporarios` | Legado (não usado pela interface) | — |
| `tipos_atendimento`, `destinos_encaminhamento` | Catálogos | — |

## 4. Atividades (012, 013, 015)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `turmas` | Nome, dias, horário, local, período, situação | `atividade_id → catalogo_atividades` |
| `turma_educadores` | Educadores da turma | `turma_id → turmas`, `usuario_id → auth.users` |
| `turma_participantes` | Entrada e saída (com motivo) | `turma_id → turmas`, `pessoa_atendida_id → pessoas_atendidas` |
| `encontros` | Data e situação (realizado, cancelado) | `turma_id → turmas` |
| `frequencias` | Presença e justificativa | `encontro_id → encontros`, `pessoa_atendida_id → pessoas_atendidas` |
| `diarios` | Planejamento e registro do encontro | `encontro_id → encontros` |
| `diario_fotos`, `diario_foto_pessoas` | Fotos e quem aparece nelas | `encontro_id → encontros`; `foto_id → diario_fotos`, `pessoa_atendida_id → pessoas_atendidas` |

## 5. Estoque (018, 019, 021, 023)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `estoque_categorias`, `estoque_destinos`, `estoque_config` | Catálogos e dias de alerta | — |
| `estoque_itens` | Item, unidade, perecível, mínimo | `categoria_id → estoque_categorias` |
| `estoque_lotes` | Lote por validade | `item_id → estoque_itens` |
| `estoque_movimentos` | Entradas (+), saídas (−) e ajustes; origem, doador, destino, pessoa, valor | `item_id`, `lote_id`, `destino_id`, `pessoa_atendida_id`, `parceiro_id → parceiros`, `campanha_id → cap_campanhas` |

## 6. Financeiro e projetos (020, 021, 023)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `fin_contas`, `fin_centros_custo`, `fin_categorias` | Cadastros | — |
| `fin_projetos` | Projeto, financiador, valor previsto, período, situação | `conta_id → fin_contas` |
| `fin_projeto_situacoes` | Histórico de mudanças de situação | `projeto_id → fin_projetos` |
| `fin_lancamentos` | Receita ou despesa numerada; estorno aponta para o original | `categoria_id`, `conta_id`, `estorno_de → fin_lancamentos`, `parceiro_id → parceiros`, `campanha_id → cap_campanhas` |
| `fin_rateios` | Divisão do lançamento entre projetos (e centros de custo) | `lancamento_id`, `projeto_id`, `centro_custo_id` |
| `fin_comprovantes` | Arquivos no bucket `financeiro-privado` | `lancamento_id → fin_lancamentos` |
| `fin_bazar_vinculos` | Vendas do bazar lançadas como receita | `movimento_id → estoque_movimentos`, `lancamento_id → fin_lancamentos` |

## 7. Parceiros (021)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `parceiros` | Tipo, nome, CPF/CNPJ, tipos de doação, etapa da prospecção, próximo contato | — |
| `parceiro_contatos` | Pessoas de contato | `parceiro_id → parceiros` |
| `parc_epocas`, `parceiro_epocas` | Épocas de doação e vínculo | `parceiro_id`, `epoca_id` |
| `parceiro_interacoes` | Contatos registrados (data, tipo, resumo, etapa antes/depois) | `parceiro_id → parceiros` |

## 8. Patrimônio (022)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `pat_categorias`, `pat_localizacoes` | Cadastros | — |
| `pat_bens` | Número automático, descrição, origem, valor, situação, baixa | `categoria_id`, `localizacao_id`, `projeto_id → fin_projetos`, `parceiro_id → parceiros`, `lancamento_id → fin_lancamentos` |
| `pat_movimentacoes` | Entrada, transferência, situação, baixa, reativação | `bem_id`, `localizacao_de`, `localizacao_para` |
| `pat_documentos` | Arquivos no bucket `patrimonio-privado` | `bem_id → pat_bens` |
| `pat_conferencias`, `pat_conferencia_itens` | Conferência por local | `localizacao_id`; `conferencia_id`, `bem_id` |

## 9. Captação (023)
| Tabela | Conteúdo | Relações |
|---|---|---|
| `cap_campanhas` | Nome, meta, período, responsável, situação | Referenciada por `fin_lancamentos.campanha_id` e `estoque_movimentos.campanha_id` |

## 10. Funções de permissão
| Função | Verdadeira para |
|---|---|
| `papel_atual()` | Devolve o papel do usuário logado (perfil ativo) |
| `usuario_tem_papel(papeis[])` | Usuário com um dos papéis |
| `pode_editar_cadastro()` | recepcao, psicologo, assistente_social |
| `pode_ler_atendimentos(area)` / `pode_escrever_area(area)` | psicologo → psicológico; assistente_social → social |
| `pode_gerir_turmas()` | admin, administrativo, recepcao |
| `pode_acessar_turma(turma)` | gestão de turmas ou educador da turma |
| `pode_usar_estoque()` / `pode_gerir_estoque()` | admin, administrativo, recepcao / admin, administrativo |
| `pode_ver_parceiros()` / `pode_gerir_parceiros()` | admin, administrativo, recepcao / admin, administrativo |
| `pode_gerir_financeiro()` | admin, administrativo (também captação) |
| `pode_gerir_patrimonio()` | admin, administrativo |
| `pode_ver_auditoria(tabela)` | fin_/cap_ → financeiro; parc → parceiros; pat_ → patrimônio; perfis_acesso → só admin |
| `contagem_protegida(n)` | Aplica "menos de 3" (`quantidade` nula e `menos_de_3` verdadeiro para 1 ou 2) |

Principais funções de consulta da Sprint 10: `dados_relatorio_cadastral()` (sem id e sem nascimento), `relatorio_atendimentos_totais(de, ate)`, `painel_inicial()`, `auditoria_listar(filtros)`.

## 11. Buckets (Storage, todos privados)
| Bucket | Conteúdo | Quem lê e envia |
|---|---|---|
| `cadastros-privados` | Fotos de identificação e termos assinados | `pode_editar_cadastro()` |
| `atividades-privadas` | Fotos do diário (`diarios/<encontro>/...`) | quem acessa a turma do encontro |
| `financeiro-privado` | Comprovantes (`lancamentos/...`) | `pode_gerir_financeiro()`; apagar só arquivo não registrado |
| `patrimonio-privado` | Documentos de bens (`bens/...`) | `pode_gerir_patrimonio()`; apagar só arquivo não registrado |

Os arquivos passam pelo proxy da API (PDF, JPEG e PNG até 6 MB).

## 12. Migrations
`001` cadastro e acesso · `002` ampliação do cadastro · `003` pedidos de acesso · `004` exclusão de responsável · `005` gravação atômica do cadastro · `006` storage de foto e termo · `007` atendimentos e sigilo · `008` último administrador · `009` desempenho · `010` remoção do perfil equipe técnica · `011` endurecimento dos atendimentos · `012` atividades, turmas e frequência · `013` catálogo de atividades · `014` programas e benefícios · `015` validações de atividades · `016` ajustes da revisão · `017` perfis conforme o Instituto · `018` estoque e doações · `019` mensagens do estoque · `020` financeiro e projetos · `021` parceiros e prospecção · `022` patrimônio · `023` captação · `024` correções das Sprints 6 a 9 · `025` consolidação e LGPD.
