# Documentação do Sistema Renascer

Índice da documentação de entrega (Sprint 10). Os textos valem para a versão com as migrations 001 a 025.

| Documento | Para quem | Conteúdo |
|---|---|---|
| [publicacao.md](publicacao.md) | Quem vai colocar o sistema no ar | Arquitetura, opções de hospedagem com custos, domínio, HTTPS, variáveis de ambiente, passo a passo e primeiro administrador |
| [custos-recorrentes.md](custos-recorrentes.md) | Coordenação e financeiro | Custos mensais e anuais (banco, arquivos, hospedagem, domínio, e-mail) |
| [replicacao.md](replicacao.md) | Outra instituição | Como montar uma instância nova, separada, com a própria marca |
| [manual-uso.md](manual-uso.md) | Toda a equipe | Um capítulo por módulo, a matriz do que cada perfil vê e faz e as mensagens comuns |
| [treinamento.md](treinamento.md) | Quem conduz o treinamento | Roteiro de sessões por perfil, com exercícios em dados fictícios |
| [modelo-dados.md](modelo-dados.md) | Manutenção técnica | Tabelas por módulo, relações, funções de permissão e buckets |
| [lgpd-seguranca.md](lgpd-seguranca.md) | Coordenação, encarregado (DPO) e manutenção | Perfis e sigilo, "menos de 3", exportações, buckets, auditoria, grants e como rodar os testes |
| [backup-incidentes.md](backup-incidentes.md) | Coordenação e manutenção | Rotina de backup, teste de restauração e resposta a incidentes |
| [importacao-planilhas.md](importacao-planilhas.md) | Quem vai migrar dados antigos | Colunas por entidade, regras de limpeza e homologação; modelos em [modelos-importacao/](modelos-importacao/) |
| [termo-aceite.md](termo-aceite.md) | Coordenação e equipe de desenvolvimento | Modelo de termo de aceite da entrega |
| [PLANO_SPRINTS_6_A_10.md](PLANO_SPRINTS_6_A_10.md) | Desenvolvimento | Plano técnico das Sprints 6 a 10 |

Roteiros de teste manuais: `ROTEIRO_TESTES_SPRINT5.md` a `ROTEIRO_TESTES_SPRINT10.md`, na raiz do repositório.
Testes de banco: `backend/supabase/testes/*.sql` (ver [lgpd-seguranca.md](lgpd-seguranca.md#como-rodar-os-testes-de-permissão)).

## O que depende do Instituto

- Nomear o encarregado de dados (DPO) e aprovar a política de privacidade e o texto do termo de consentimento.
- Criar as contas de hospedagem e do Supabase em nome do Instituto, escolher os planos e apontar o DNS.
- Validar as regras ainda marcadas como "a validar" (rateio do financeiro, indicadores da captação, anexos do patrimônio).
- Entregar as planilhas reais para importação (se houver), conferir as amostras e aprovar a carga.
- Agendar o treinamento e assinar o termo de aceite.
