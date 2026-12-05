# Publicação e hospedagem

> **Valores de referência de dez/2026. Confira sempre no site de cada fornecedor antes de contratar**: preços, limites e termos de uso mudam com frequência e variam com o câmbio do dólar.

## 1. Arquitetura

```
Navegador ──HTTPS──▶ Frontend Next.js (porta 3000)
                        │  /api/*  (rewrite para API_URL)
                        ▼
                     API NestJS (porta 3001) ──HTTPS──▶ Supabase (Postgres + Auth + Storage)
```

- **Frontend** (`frontend/`, Next.js 15): telas. Todas as chamadas vão para `/api/...` no mesmo domínio; o Next encaminha para a API (variável `API_URL`).
- **API** (`backend/`, NestJS): repassa as chamadas ao Supabase acrescentando a chave pública e o token da sessão; faz o proxy de arquivos (PDF, JPEG e PNG até 6 MB) e a gestão de usuários (única parte que usa a chave `service_role`).
- **Supabase**: banco Postgres com todas as regras de acesso (RLS e funções), autenticação e armazenamento privado de arquivos (buckets).

O navegador nunca recebe a chave `service_role` nem fala direto com o Supabase.

## 2. Opções comparadas

### Frontend (Next.js)
| Opção | Custo mensal (ref.) | Observações |
|---|---|---|
| Vercel Hobby | Gratuito | Termos restringem a uso **não comercial/pessoal**. Uma ONG pode se enquadrar ou não: confirme com a Vercel antes. |
| Vercel Pro | ~US$ 20 por usuário/mês | Sem restrição de uso; bom desempenho para Next.js. |
| Render (Web Service) | Gratuito com hibernação após 15 min sem uso; Starter ~US$ 7/mês | No gratuito a primeira abertura depois da pausa demora ~1 min. |
| Railway | Hobby ~US$ 5/mês com crédito de uso incluído | Cobra pelo consumo acima do crédito. |

### API (NestJS)
| Opção | Custo mensal (ref.) | Observações |
|---|---|---|
| Render Starter | ~US$ 7/mês | O plano gratuito hiberna; não recomendado em produção. |
| Railway Hobby | ~US$ 5/mês (crédito de uso) | Frontend e API podem ficar no mesmo projeto. |

Também é possível rodar **frontend e API no mesmo provedor** (Render ou Railway), o que simplifica a configuração.

### Banco, autenticação e arquivos (Supabase)
| Plano | Custo mensal (ref.) | Limites principais |
|---|---|---|
| Free | Gratuito | 500 MB de banco, 1 GB de arquivos, **pausa após inatividade**, **sem backup gerenciado** |
| Pro | ~US$ 25/mês | 8 GB de banco, 100 GB de arquivos, backups diários (7 dias), sem pausa |

### Recomendação
- **Produção**: Supabase **Pro** (backups diários e sem pausa). Se o orçamento não permitir, use o Free **com a rotina própria de `pg_dump` e cópia dos buckets** descrita em [backup-incidentes.md](backup-incidentes.md) e um acesso semanal para evitar a pausa.
- **Frontend e API**: Render ou Railway, no plano pago mais barato (sem hibernação). Total típico: US$ 30 a 40 por mês (ver [custos-recorrentes.md](custos-recorrentes.md)).
- **Propriedade**: todas as contas (Supabase, hospedagem, domínio, e-mail) devem ser criadas **em nome do Instituto**, com e-mail institucional e pelo menos duas pessoas com acesso de administrador. O desenvolvedor recebe acesso de colaborador, que pode ser retirado.

## 3. Domínio e HTTPS
- Use um subdomínio do site do Instituto, por exemplo `sistema.<dominio>.org.br`.
- No painel de DNS do domínio (registro.br ou o provedor atual), crie um registro **CNAME** `sistema` apontando para o endereço que o provedor de hospedagem informar (por exemplo `meu-app.onrender.com`).
- Se a API ficar em serviço separado, use outro subdomínio (`api-sistema.<dominio>.org.br`) ou deixe-a só no endereço interno do provedor: o navegador não acessa a API diretamente, só o frontend.
- O HTTPS é emitido automaticamente pelo provedor (Let's Encrypt) depois que o DNS propaga (de minutos a 24 h). Não use o sistema sem HTTPS.

## 4. Variáveis de ambiente

| Onde | Variável | Valor |
|---|---|---|
| Frontend | `API_URL` | Endereço da API, por exemplo `https://api-sistema.<dominio>.org.br` ou o endereço interno do provedor. **Precisa estar definida também no momento do build** (o Next grava o rewrite no build). |
| API | `SUPABASE_URL` | `https://<projeto>.supabase.co` (Supabase → Project Settings → API) |
| API | `SUPABASE_ANON_KEY` | Chave pública `anon` |
| API | `SUPABASE_SERVICE_ROLE_KEY` | Chave `service_role`. **Só na API**, nunca no frontend, no Git ou em mensagens. Usada só para criar contas e gerar senhas temporárias. |
| API | `WEB_ORIGIN` | Endereço público do frontend (`https://sistema.<dominio>.org.br`); aceita vários separados por vírgula |
| API | `PORT` | Porta (o provedor costuma definir; padrão 3001) |
| API | `HOST` | `0.0.0.0` |

Em desenvolvimento, as variáveis ficam em `backend/.env` (modelo em `backend/.env.example`). Em produção, cadastre-as no painel do provedor.

## 5. Passo a passo
1. **Supabase**: crie o projeto (região São Paulo, `sa-east-1`), anote a URL e as chaves.
2. **Banco**: no SQL Editor, aplique as migrations **na ordem**, de `001_cadastro_entrada.sql` até `025_consolidacao_lgpd.sql` (pasta `backend/supabase/migrations`). Todas são seguras para repetir. As migrations 006, 012, 020 e 022 criam os buckets privados `cadastros-privados`, `atividades-privadas`, `financeiro-privado` e `patrimonio-privado` e as políticas deles.
3. **Não aplique** a seed `backend/supabase/seeds/001_dados_mock.sql` em produção (só tem dados fictícios).
4. **Auth** (Supabase → Authentication):
   - desative o cadastro público (*Allow new users to sign up* desligado): as contas são criadas pela tela "Usuários e acessos";
   - em *URL Configuration*, defina **Site URL** = `https://sistema.<dominio>.org.br` e acrescente em **Redirect URLs** `https://sistema.<dominio>.org.br/alterar-senha` (link de redefinição de senha);
   - configure o SMTP próprio do Instituto (Authentication → SMTP) para que os e-mails de senha saiam do domínio do Instituto (o SMTP padrão do Supabase tem limite baixo de envios).
5. **API**: crie o serviço apontando para o repositório, com comando de build `npm install && npm run build -w backend` e de início `npm run start:prod -w backend`; cadastre as variáveis da seção 4.
6. **Frontend**: crie o serviço com build `npm install && npm run build -w frontend` e início `npm run start -w frontend`; cadastre `API_URL` (disponível no build).
7. **Domínio**: configure o CNAME e aguarde o HTTPS.
8. **Primeiro administrador**:
   - em Supabase → Authentication → Users, crie o usuário da coordenação (e-mail institucional e senha forte);
   - copie o UUID e, no SQL Editor, rode:
     ```sql
     insert into public.perfis_acesso (user_id, nome, papel) values ('<uuid>', 'Nome da Coordenação', 'admin');
     ```
   - entre no sistema com essa conta e crie os demais usuários pela tela "Usuários e acessos" (cada um recebe uma senha temporária, mostrada uma única vez).
9. **Conferência**: rode `backend/supabase/testes/025_matriz_permissoes.sql` no SQL Editor (não deixa resíduo) e siga `ROTEIRO_TESTES_SPRINT10.md`.

## 6. Atualizações futuras
- Novas migrations são aplicadas em ordem, depois de um backup (ver [backup-incidentes.md](backup-incidentes.md)).
- O código é publicado pelo provedor a cada atualização da branch principal (deploy automático) ou manualmente.
- Teste antes em um projeto Supabase de homologação quando a mudança mexer em dados.
