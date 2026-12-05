# Custos recorrentes

> **Valores de referência de dez/2026, conferir no site de cada fornecedor.** Conversão estimada a R$ 5,50 por US$ 1; o valor em reais varia com o câmbio e com o IOF do cartão (cerca de 3,5% em compras internacionais).

## Cenário recomendado (produção)

| Item | Fornecedor | Mensal (US$) | Mensal (R$ aprox.) | Anual (R$ aprox.) |
|---|---|---|---|---|
| Banco, autenticação e arquivos | Supabase Pro | 25 | 140 | 1.680 |
| Frontend (Next.js) | Render Starter ou Railway | 5 a 7 | 30 a 40 | 360 a 480 |
| API (NestJS) | Render Starter ou Railway | 5 a 7 | 30 a 40 | 360 a 480 |
| Domínio `.org.br` | registro.br | — | ~3,50 | ~40 |
| E-mail institucional (envio de senhas) | Provedor atual do Instituto ou SMTP transacional (ex.: plano gratuito de serviços como Brevo) | 0 | 0 | 0 |
| **Total** | | **~35 a 39** | **~200 a 225** | **~2.440 a 2.680** |

## Cenário mínimo (orçamento apertado)

| Item | Fornecedor | Mensal (R$ aprox.) | Observação |
|---|---|---|---|
| Supabase Free | Supabase | 0 | 500 MB de banco e 1 GB de arquivos; pausa por inatividade; **sem backup gerenciado**: exige a rotina de `pg_dump` mensal |
| Frontend + API | Railway Hobby (um projeto com os dois serviços) | ~30 | O crédito de uso costuma cobrir uso baixo |
| Domínio | registro.br | ~3,50 | ~R$ 40/ano |
| **Total** | | **~35** | ~R$ 420/ano |

Riscos do cenário mínimo: perda de dados se a rotina de backup falhar, pausa do banco depois de dias sem uso e limite de 1 GB para fotos e documentos.

## O que faz o custo crescer
- **Arquivos** (fotos de cadastro, termos, comprovantes, documentos de bens, fotos do diário): o Pro inclui 100 GB; acima disso o Supabase cobra por GB.
- **Mais pessoas com acesso**: não muda o custo do Supabase nem do Render/Railway. Muda na Vercel Pro (cobrança por usuário da equipe de desenvolvimento, não da equipe do Instituto).
- **Tráfego**: o uso de uma instituição deste porte fica muito abaixo das franquias.

## Custos que não são de infraestrutura
- Manutenção evolutiva e correções (horas de desenvolvimento), se contratadas.
- Tempo da equipe para treinamento e conferência dos relatórios.
- Eventual certificação/assessoria de LGPD (encarregado externo), se o Instituto optar.

## Quem paga e onde
Todas as assinaturas em nome do Instituto, com cartão ou boleto da instituição, e os acessos administrativos com pelo menos duas pessoas da coordenação (ver [publicacao.md](publicacao.md#recomendação)).
