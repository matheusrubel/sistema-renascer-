# Roteiro de testes — Sprint 10 (consolidação, exportação Excel, "menos de 3", painel e LGPD)

Use apenas dados fictícios. Marque cada item e anote o que falhar (tela, perfil, mensagem).

## 0. Preparação

- [ ] Migrations até **025_consolidacao_lgpd.sql** aplicadas no SQL Editor (depois da 024).
- [ ] No SQL Editor, rodar **inteiros** `backend/supabase/testes/025_matriz_permissoes.sql` e `backend/supabase/testes/025_consolidacao.sql`: a consulta final de cada um não traz nenhuma linha com `ok = false`. Conferir depois que nenhum usuário `teste+…@exemplo.invalid` ficou em Authentication → Users.
- [ ] Janelas anônimas com os 6 perfis: Coordenação, Administrativo, Recepção, Psicologia, Serviço social e Educador.
- [ ] Ter Excel **e** LibreOffice Calc para abrir as planilhas.

## 1. Menu, rótulo e painel inicial

- [ ] Em todos os perfis, o primeiro item do menu é **Início** (`/painel`). A rota `/` continua sendo Cadastros (o educador continua indo para Atividades).
- [ ] **Administrativo:** o rodapé da barra lateral mostra "Administrativo" (não "Equipe").
- [ ] **Coordenação e Administrativo:** cartões Cadastros, Atividades e turmas, Estoque e doações, Parceiros e doadores, Financeiro e projetos, Captação de recursos e Patrimônio.
- [ ] **Recepção:** só Cadastros, Atividades e turmas, Estoque e doações, Parceiros e doadores.
- [ ] **Psicologia e Serviço social:** só Atendimentos (meus atendimentos do mês) e Cadastros.
- [ ] **Educador:** só "Minhas turmas", contando apenas as turmas em que está escalado.
- [ ] Contagens de pessoas com 1 ou 2 aparecem como "menos de 3", com a nota de rodapé. Clicar em um cartão abre o módulo.

## 2. Relatórios cadastrais ("menos de 3")

- [ ] Coordenação: abrir "Relatórios cadastrais". Os números batem com os cadastros ativos (a tela não depende mais de id nem data de nascimento).
- [ ] Linhas com 1 ou 2 pessoas mostram "menos de 3" **sem barra**; linhas com 3 ou mais mostram número e barra. O resumo (cadastros, famílias, prioritários) segue a mesma regra.
- [ ] Filtrar até sobrar 1 ou 2 cadastros: o texto vira "Mostrando menos de 3 de N cadastros ativos".
- [ ] **Exportar Excel** (não há mais "Exportar CSV"): a planilha abre, tem a aba "Informações" com filtros e a nota, e a coluna Quantidade traz "menos de 3" nas mesmas linhas da tela.
- [ ] **Imprimir**: a impressão mostra "menos de 3" igual à tela.
- [ ] Recepção e Educador: o menu não mostra o item e a página diz "Seu perfil não acessa os relatórios cadastrais".

## 3. Cadastros: exportação com minimização

- [ ] **Recepção** (ou Psicologia/Serviço social): "Exportar Excel" gera planilha só com Nome, Nascimento (data), Escola, Bairro, Forma de entrada, Acompanhamento prioritário (Sim/Não) e Situação do cadastro. O texto livre da situação prioritária **não** aparece. A aba "Informações" traz os filtros e o aviso "uso restrito (LGPD)".
- [ ] **Coordenação/Administrativo:** "Exportar contatos" gera planilha só com nome, situação, telefones, WhatsApp, e-mail, responsáveis, bairro e município (sem nascimento nem endereço completo), com aviso de LGPD.

## 4. Relatório da turma

- [ ] Atividades → turma → "Relatório da turma" → Gerar → **Exportar Excel**: abas "Frequência" (percentual formatado) e "Encontros" (data dd/mm/aaaa), aviso de LGPD. "Imprimir" continua funcionando.
- [ ] Educador: o mesmo, só para a própria turma.

## 5. Estoque

- [ ] Saldo e validade → **Exportar saldo**: aba "Saldo" (saldo numérico, "Abaixo do mínimo" = Sim quando for o caso, próxima validade como data) e aba "Lotes".
- [ ] Movimentações → **Exportar Excel** (substitui o CSV): abas "Movimentações" e "Saídas por destino", filtros na aba "Informações"; quando houver doação a família, aparece o aviso de LGPD.

## 6. Atendimentos: aba Totais

- [ ] **Psicologia:** abas "Registros" e "Totais". Em "Totais", período padrão de 1º de janeiro até hoje; mostra atendimentos, pessoas atendidas e encaminhamentos, e as tabelas por mês, por tipo e pela situação dos encaminhamentos, **sem nomes**. Só atendimentos psicológicos entram.
- [ ] Grupos com 1 ou 2 mostram "menos de 3" na tela, no Excel e na impressão.
- [ ] Período com início depois do fim mostra "O início do período não pode ser depois do fim.".
- [ ] **Serviço social:** os totais são só da área social.
- [ ] Coordenação, Recepção e Educador: continuam sem acesso a atendimentos (sem aba Totais).

## 7. Usuários e acessos: trilha de alterações (Coordenação)

- [ ] Abas "Usuários" e "Trilha de alterações".
- [ ] Criar um usuário de teste e depois mudar o perfil dele: a trilha (filtro "Perfis de acesso") mostra o cadastro e a mudança "papel: Educação → Recepção", com o nome de quem fez.
- [ ] Desativar e reativar o usuário aparece como "ativo: Ativo → Inativo" e o contrário.
- [ ] Filtros por cadastro, autor e período funcionam; **Exportar Excel** traz as linhas e os campos alterados.
- [ ] Administrativo: não abre "Usuários e acessos" ("Somente a coordenação gerencia usuários").

## 8. Planilhas (todas as exportações)

- [ ] Cada planilha abre sem aviso de reparo no **Excel** e no **LibreOffice**.
- [ ] Aba "Informações" com título, "Gerado em" e filtros; datas em dd/mm/aaaa; valores em R$ onde houver dinheiro.
- [ ] Textos que começam com `=`, `+`, `-` ou `@` aparecem como texto (não viram fórmula).

## 9. Ponta a ponta por perfil (todos os módulos)

Seguir, com cada perfil, o roteiro das Sprints 5 a 9 (`ROTEIRO_TESTES_SPRINT5.md` a `ROTEIRO_TESTES_SPRINT8.md` e o da captação) e conferir que nenhum perfil vê dados de outro. Comparar os totais dos relatórios com as planilhas do Instituto.

## 10. Documentação

- [ ] `docs/README.md` lista todos os documentos e os links funcionam.
- [ ] `README.md` da raiz descreve os módulos, as migrations 001 a 025, os comandos e os perfis.
