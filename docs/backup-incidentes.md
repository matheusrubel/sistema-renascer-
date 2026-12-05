# Backup e resposta a incidentes

## 1. Backups

### O que precisa de cópia
1. **Banco** (todas as tabelas, inclusive `auth.users` e `perfis_acesso`).
2. **Arquivos dos buckets**: `cadastros-privados`, `atividades-privadas`, `financeiro-privado`, `patrimonio-privado`.
3. **Configuração**: variáveis de ambiente (guardadas em cofre de senhas do Instituto, nunca em planilha ou e-mail) e a versão do código (repositório Git).

### Rotina
| Frequência | O quê | Quem |
|---|---|---|
| Diária (automática) | Backup do banco pelo Supabase **Pro** (retenção de 7 dias) | Supabase |
| Mensal | `pg_dump` completo + cópia dos buckets, guardados pelo Instituto em mídia própria criptografada (ex.: disco externo com BitLocker ou pasta criptografada em nuvem institucional) | Responsável técnico do Instituto |
| Antes de cada migration | `pg_dump` | Quem aplica a migration |

No plano **Free** não há backup gerenciado: a rotina mensal passa a ser **semanal**.

### Comandos de referência
```bash
# Banco (pegue a "connection string" em Supabase → Project Settings → Database; use a do pooler em modo sessão)
pg_dump "postgresql://postgres.<projeto>:<senha>@<host>:5432/postgres" --format=custom --no-owner --file=renascer-AAAA-MM-DD.dump

# Arquivos: Supabase CLI (ou o painel Storage → download), um bucket por vez
supabase storage cp -r ss:///cadastros-privados ./backup-AAAA-MM-DD/cadastros-privados --experimental
```
Guarde no mínimo os 12 últimos backups mensais. Os arquivos contêm dados pessoais sensíveis: mesma proteção do sistema.

### Teste de restauração (semestral)
1. Crie um projeto Supabase de **homologação** (vazio).
2. Restaure: `pg_restore --no-owner --dbname="<conexão da homologação>" renascer-AAAA-MM-DD.dump`.
3. Envie os arquivos dos buckets.
4. Entre com um usuário de teste e confira: quantidade de cadastros, um atendimento, um lançamento financeiro e um documento de bem.
5. Registre data, responsável e resultado; apague o projeto de homologação ao final.

## 2. Resposta a incidentes
Incidente: acesso indevido, vazamento (ex.: planilha enviada para fora), perda de dados, conta comprometida, computador perdido com sessão aberta.

### Procedimento
1. **Conter** (imediato)
   - Desative em **Usuários e acessos** a conta envolvida; se houver suspeita sobre a coordenação, use o painel do Supabase (Authentication → Users → *Ban*).
   - Encerre sessões: troque a senha do usuário (o token antigo expira em até 1 hora).
2. **Trocar chaves** (se houver suspeita sobre o servidor ou as variáveis)
   - Supabase → Project Settings → API → gere novas chaves (JWT secret / API keys) e atualize `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` na API;
   - troque a senha do banco e as senhas das contas de hospedagem.
3. **Investigar**
   - **Usuários e acessos → Trilha de alterações** (perfis concedidos ou alterados, mudanças em cadastros de gestão);
   - registros de acesso aos históricos de atendimento (`acessos_historico`) e emissões (`emissoes_historico`);
   - logs do Supabase (Logs → Auth e API) e da hospedagem;
   - identifique dados, titulares e período afetados.
4. **Comunicar**
   - o encarregado de dados (DPO) do Instituto, no mesmo dia;
   - a **ANPD** e os titulares quando o incidente puder causar risco ou dano relevante (dados sensíveis, de crianças e adolescentes, em larga escala), em até **3 dias úteis** do conhecimento, pelo formulário no site da ANPD (Resolução CD/ANPD nº 15/2024);
   - responsáveis legais, no caso de crianças e adolescentes.
5. **Recuperar**: restaure dados perdidos a partir do backup (seção 1), sem sobrescrever o que foi registrado depois — use a restauração em homologação e copie só o necessário.
6. **Registrar**: data e hora, como foi descoberto, dados afetados, medidas tomadas, comunicações feitas e lições aprendidas. Guarde o registro mesmo quando não houver comunicação à ANPD.

### Contatos (preencher)
| Papel | Nome | Telefone | E-mail |
|---|---|---|---|
| Encarregado de dados (DPO) | | | |
| Coordenação | | | |
| Responsável técnico / manutenção | | | |
| Conta Supabase (administradores) | | | |
