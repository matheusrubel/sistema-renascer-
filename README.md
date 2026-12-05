# Sistema Renascer

Sistema de gestão social e administrativa do Instituto de Ação Social Renascer: cadastro e recepção, atendimentos sigilosos, atividades e turmas, estoque e doações, financeiro e projetos, parceiros, captação de recursos e patrimônio, com regras de acesso por perfil validadas pelo Instituto.

## Módulos

| Módulo | Rota | Destaques |
|---|---|---|
| Início (painel) | `/painel` | Cartões com os indicadores do dia, só dos módulos do perfil |
| Cadastros | `/` | Ficha em 7 etapas, foto e termo de consentimento em armazenamento privado, inativação sem apagar, contatos para a coordenação, exportação Excel com colunas mínimas |
| Relatórios cadastrais | `/relatorios` | Totais por faixa etária, sexo, território, escola, forma de entrada e prioridade, com a regra de "menos de 3" |
| Atendimentos | `/atendimentos` | Social e psicológico com sigilo por área, versões, encaminhamentos, emissão registrada de histórico e totais sem nomes |
| Atividades e turmas | `/atividades` | Turmas, participantes, frequência, diário com fotos autorizadas, relatório com Excel |
| Estoque e doações | `/estoque` | Lotes e validade, entradas (parceiro e campanha), saídas por destino, conferência, Excel |
| Parceiros e doadores | `/parceiros` | Cadastro, contatos, épocas de doação, prospecção e acompanhamento |
| Financeiro e projetos | `/financeiro` | Lançamentos com rateio, estorno, comprovantes, painel de projetos, prestação de contas |
| Captação de recursos | `/captacao` | Campanhas com meta e arrecadado (receitas + itens doados) |
| Patrimônio | `/patrimonio` | Bens numerados, movimentações, documentos, conferência por local, relatórios |
| Usuários e acessos | `/usuarios` | Contas, perfis, pedidos de acesso e trilha de alterações (só coordenação) |

Exportações em Excel (`.xlsx` com a aba "Informações") e PDF pela impressão do navegador.

## Perfis

| Perfil | Resumo |
|---|---|
| Coordenação (`admin`) | Gestão de tudo, usuários e trilha; no cadastro só contato e endereço; sem atendimentos |
| Administrativo (`administrativo`) | Igual à coordenação, sem gerenciar usuários |
| Recepção (`recepcao`) | Cadastro completo, turmas, estoque, consulta de parceiros |
| Psicologia (`psicologo`) | Cadastro, atendimento psicológico (dos sociais só data, tipo e profissional), relatórios |
| Serviço social (`assistente_social`) | Cadastro, atendimento social, relatórios |
| Educação (`educador`) | Só as próprias turmas: frequência, diário e fotos |

Matriz completa em [docs/manual-uso.md](docs/manual-uso.md). As regras valem no banco (RLS e funções), não só na tela.

## Tecnologia e estrutura

- `frontend/` — Next.js 15, React, TypeScript e Tailwind CSS. Telas em `frontend/app`, camada de dados em `frontend/src/supabase.ts`, exportação em `frontend/src/exportacao.ts` (exceljs carregado sob demanda).
- `backend/` — API NestJS que encaminha as chamadas ao Supabase com o token da sessão, faz o proxy de arquivos (PDF, JPEG, PNG até 6 MB) e a gestão de usuários.
- `backend/supabase/migrations/` — esquema, RLS, funções e buckets (`001` a `025`).
- `backend/supabase/testes/` — testes de permissão em SQL (rodam em `begin ... rollback`).
- `backend/supabase/seeds/` — dados fictícios só para desenvolvimento.
- `docs/` — documentação de entrega ([índice](docs/README.md)).

## Banco de dados (Supabase)

Aplique as migrations **em ordem** no SQL Editor (todas são seguras para repetir):

`001` cadastro e acesso · `002` ampliação do cadastro · `003` pedidos de acesso · `004` exclusão de responsável · `005` gravação atômica do cadastro · `006` foto e termo (bucket `cadastros-privados`) · `007` atendimentos e sigilo · `008` último administrador · `009` desempenho · `010` remoção do perfil equipe técnica · `011` endurecimento dos atendimentos · `012` atividades, turmas e frequência (bucket `atividades-privadas`) · `013` catálogo de atividades · `014` programas e benefícios · `015` validações de atividades · `016` ajustes da revisão · `017` perfis conforme o Instituto · `018` estoque e doações · `019` mensagens do estoque · `020` financeiro e projetos (bucket `financeiro-privado`) · `021` parceiros e prospecção · `022` patrimônio (bucket `patrimonio-privado`) · `023` captação · `024` correções das Sprints 6 a 9 · `025` consolidação e LGPD.

Buckets privados: `cadastros-privados`, `atividades-privadas`, `financeiro-privado`, `patrimonio-privado` (criados pelas migrations).

Testes: rode `backend/supabase/testes/025_matriz_permissoes.sql` e `025_consolidacao.sql` inteiros no SQL Editor; a consulta final não pode ter `ok = false` ([detalhes](docs/lgpd-seguranca.md#8-como-rodar-os-testes-de-permissão)).

## Como rodar (desenvolvimento)

Requisitos: Node.js 20 ou superior e um projeto Supabase.

1. Instale as dependências na raiz: `npm install`.
2. Copie `backend/.env.example` para `backend/.env` e preencha `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` (só no backend; necessária para a tela de usuários).
3. Aplique as migrations `001` a `025`. Opcional, só em desenvolvimento: `backend/supabase/seeds/001_dados_mock.sql`.
4. Crie o primeiro usuário em Supabase → Authentication e o perfil:
   `insert into public.perfis_acesso (user_id, nome, papel) values ('<uuid>', 'Nome', 'admin');`
   Os demais usuários são criados pela tela "Usuários e acessos". Mantenha o cadastro público do Supabase Auth desligado.
5. `npm run dev` inicia o frontend (`http://localhost:3000`) e a API (`http://localhost:3001/api`, saúde em `/api/health`).

## Comandos

- `npm run dev` — Next.js e NestJS juntos, em modo de desenvolvimento.
- `npm run build` — compila frontend e backend.
- `npm run start` — inicia os builds de produção.
- Verificação de tipos: `cd frontend && npx tsc --noEmit -p .` e `cd backend && npx tsc --noEmit -p .`.

## Publicação

Variáveis: frontend `API_URL` (também no build); API `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WEB_ORIGIN`, `PORT`, `HOST`. Opções de hospedagem, custos, domínio, HTTPS e passo a passo em [docs/publicacao.md](docs/publicacao.md) e [docs/custos-recorrentes.md](docs/custos-recorrentes.md).

## Documentação

[Índice](docs/README.md) · [Publicação](docs/publicacao.md) · [Custos](docs/custos-recorrentes.md) · [Replicação](docs/replicacao.md) · [Manual de uso](docs/manual-uso.md) · [Treinamento](docs/treinamento.md) · [Modelo de dados](docs/modelo-dados.md) · [LGPD e segurança](docs/lgpd-seguranca.md) · [Backup e incidentes](docs/backup-incidentes.md) · [Importação de planilhas](docs/importacao-planilhas.md) · [Termo de aceite](docs/termo-aceite.md)

Roteiros de teste manuais: `ROTEIRO_TESTES_SPRINT3.md` a `ROTEIRO_TESTES_SPRINT10.md`.
