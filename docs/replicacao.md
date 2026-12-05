# Replicação para outra instituição

O sistema pode ser instalado para outra organização como uma **instância nova e totalmente separada**: outro projeto Supabase (outro banco, outros usuários, outros arquivos) e outra hospedagem. Nenhum dado é compartilhado entre instituições; não existe "multi-instituição" no mesmo banco.

## Passo a passo

1. **Código**: crie uma cópia (fork) do repositório para a nova instituição ou use a mesma versão com outro deploy.
2. **Novo projeto Supabase** (conta em nome da nova instituição), região `sa-east-1`.
3. **Migrations**: aplique `001` a `025` em ordem no SQL Editor (ver [publicacao.md](publicacao.md#5-passo-a-passo)). Elas criam as tabelas, as regras de acesso, as funções e os **buckets privados** (`cadastros-privados`, `atividades-privadas`, `financeiro-privado`, `patrimonio-privado`).
4. **Não rode a seed de dados fictícios** em produção.
5. **Auth**: cadastro público desligado, Site URL e Redirect URL `/alterar-senha` com o domínio novo, SMTP próprio.
6. **Primeiro administrador**: crie o usuário no Supabase e insira o perfil `admin` em `perfis_acesso` (comando em [publicacao.md](publicacao.md)).
7. **Identidade visual**:
   - logo: substitua `frontend/public/assets/logo-renascer.png` (mesmo nome, PNG quadrado, fundo transparente ou branco);
   - nome: procure e troque "Instituto Renascer" e "Instituto de Ação Social Renascer" nos arquivos de `frontend/app` (barra lateral, cabeçalhos de impressão, títulos das planilhas, termo de consentimento em `frontend/app/termo-consentimento.ts`);
   - cores: a cor principal é `#332652` (roxo) e a de destaque `#f5d66c` (amarelo); estão em `frontend/src/styles.css`, `frontend/src/ui.css` e nas classes das telas.
8. **Catálogos**: a nova instituição cadastra as próprias atividades, programas, benefícios, categorias de estoque, destinos, categorias financeiras, centros de custo, épocas de doação, categorias e locais de patrimônio (telas de cadastros de cada módulo).
9. **Termo de consentimento e política**: revise o texto do termo (`termo-consentimento.ts`) com o encarregado de dados da nova instituição.
10. **Hospedagem e domínio**: novos serviços de frontend e API com as variáveis do projeto novo; subdomínio da nova instituição.
11. **Conferência**: rode `backend/supabase/testes/025_matriz_permissoes.sql` e o roteiro de testes.

## O que muda entre instituições
- Regras de perfil (quem vê o quê) estão no banco. Se a nova instituição tiver regras diferentes de sigilo, a mudança é feita em uma migration nova (funções `pode_*` e políticas), nunca editando as antigas.
- Campos do cadastro seguem as fichas do Instituto Renascer; outra instituição pode precisar de ajustes de formulário.

## Separação dos dados
- Cada instituição tem o próprio projeto Supabase, com chaves próprias. A chave `service_role` de uma não abre a outra.
- Backups, exportações e logs também são separados. Nunca restaure o backup de uma instituição no projeto de outra.
