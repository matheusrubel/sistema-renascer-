# Roteiro de testes — Sprint 7 (doadores, parceiros e prospecção)

Use apenas dados fictícios. Marque cada item e anote o que falhar (tela, perfil, mensagem).

## 0. Preparação

- [ ] Migration **021_parceiros_prospeccao.sql** aplicada no SQL Editor (depois da 020).
- [ ] Janelas anônimas: Coordenação (ou Administrativo), Recepção e Psicologia.
- [ ] Existe ao menos um item de estoque ativo (ex.: **Arroz 5 kg**), uma categoria de receita e um projeto ativo no financeiro.

## 1. Menu e acesso

- [ ] **Coordenação, Administrativo e Recepção:** o menu mostra "Parceiros e doadores", logo depois de "Estoque e doações".
- [ ] **Psicologia, Serviço social e Educador:** o menu **não** mostra; abrir `/parceiros` mostra "Seu perfil não acessa os parceiros".
- [ ] **Recepção:** vê as abas "Parceiros" e "Acompanhamento", mas **não** vê "Épocas", o botão "Novo parceiro" nem as ações Editar, Registrar contato, Desativar e Histórico de alterações.
- [ ] Em "Usuários e acessos", a descrição da Recepção cita "consulta parceiros".

## 2. Épocas (Coordenação)

- [ ] Aba "Épocas": aparecem Páscoa, Dia das Crianças, Natal, Volta às aulas e Outra (são de teste).
- [ ] Adicionar **Campanha do agasalho**. Repetir o nome com maiúsculas mostra "Já existe uma época com este nome".
- [ ] Renomear, desativar e reativar funcionam (confirmação na própria tela, sem janela do navegador). O ícone de relógio mostra o histórico.

## 3. Cadastro do parceiro (Coordenação)

- [ ] "Novo parceiro": tipo **Empresa**, nome **Mercado Fictício Ltda**, cidade, tipo de doação **Alimentos**, épocas **Páscoa** e **Natal**.
- [ ] CPF/CNPJ com 7 dígitos mostra "CPF deve ter 11 dígitos e CNPJ 14". Com 14 dígitos, a máscara fica `00.000.000/0000-00`.
- [ ] Contatos: **Ana** (principal, telefone e e-mail) e, com "Adicionar contato", **Bruno**. E-mail "bruno@" mostra "E-mail do contato inválido".
- [ ] Salvar mostra "Parceiro “…” cadastrado.". A lista mostra o tipo, a cidade, o chip "Alimentos", "Natal, Páscoa", Ana com telefone e o selo "Parceiro".
- [ ] Cadastrar outro parceiro com o **mesmo CNPJ** mostra "Já existe um parceiro com este CPF/CNPJ".
- [ ] Editar: remover o contato Bruno e tirar Páscoa. Salvar. O detalhe mostra só Ana e só Natal; o "Histórico de alterações" mostra as mudanças (o contato removido continua guardado, desativado).

## 4. Prospecção (Coordenação)

- [ ] Ação "Registrar contato" (telefone): data futura não é aceita; sem resumo mostra "Escreva o resumo do contato"; próximo contato igual ou antes da data mostra "O próximo contato deve ser depois da data da interação".
- [ ] Registrar uma **Reunião**, etapa **Proposta enviada**, próximo contato **daqui a 3 dias**. A lista mostra "Proposta enviada" e "próximo: dd/mm/aaaa".
- [ ] Aba "Acompanhamento": o parceiro aparece em **"Próximos 7 dias"**, com o último contato (resumo).
- [ ] Cadastrar um parceiro "A contatar" com próximo contato **ontem**: aparece em **"Atrasados"** (vermelho), acima dos demais. Um "A contatar" sem data aparece em **"Sem data"**.
- [ ] Registrar um contato **sem** próximo contato apaga a data marcada (aviso no modal).
- [ ] O detalhe mostra a linha do tempo das interações com data, tipo, resumo, responsável e "etapa: Parceiro → Proposta enviada".

## 5. Entrada de estoque com parceiro (Recepção)

- [ ] Estoque → "Saldo e validade" → entrada no Arroz: há o campo "Parceiro cadastrado (opcional)".
- [ ] Digitar 2 letras do nome lista o parceiro; escolher mostra "Doador: Mercado Fictício Ltda" e "trocar", e o campo texto "Doador" some.
- [ ] Registrar **12** pacotes. Na aba "Movimentações", a entrada mostra o nome do parceiro no lugar do doador.
- [ ] Sem parceiro, o campo texto "Doador" continua funcionando como antes.

## 6. Receita com parceiro (Coordenação)

- [ ] Financeiro → Lançamentos → "Novo lançamento" → **Receita**: há o campo "Parceiro (opcional)". Escolher o parceiro, R$ 250,00, categoria e projeto. Registrar.
- [ ] A lista de lançamentos mostra "Parceiro: Mercado Fictício Ltda". Em **Despesa** o campo de parceiro não aparece.

## 7. Histórico de doações

- [ ] **Coordenação:** "Ver histórico" do parceiro mostra a entrada de estoque (item, quantidade, unidade) e a receita de R$ 250,00, com "Receitas líquidas (após estornos)" = R$ 250,00.
- [ ] Estornar a receita no financeiro: o histórico mostra a receita "estornado" e o estorno negativo; o total líquido vai a **R$ 0,00**.
- [ ] Filtro de período no detalhe funciona. "Imprimir ficha do parceiro" abre a ficha.
- [ ] **Recepção:** o mesmo detalhe mostra a entrada de estoque, mas **não** mostra "Receitas no financeiro" nem nenhum valor em R$.

## 8. Filtros, exportação e impressão

- [ ] Filtros por busca (nome, CPF/CNPJ ou nome de contato), tipo, tipo de doação, época (Natal mostra; Volta às aulas esconde), etapa e situação.
- [ ] "Doações de / até": um período sem doações esconde o parceiro; um período com a entrada de hoje o mostra.
- [ ] "Exportar Excel" baixa a planilha com o aviso LGPD (a coluna "Total de receitas" só para a gestão). "Imprimir" abre o relatório com os filtros (a Recepção não vê a coluna de receitas).

## 9. Desativar e reativar (Coordenação)

- [ ] "Desativar" (confirmação na tela): o parceiro some da lista de ativos e **não aparece** na busca de parceiro da entrada de estoque nem da receita.
- [ ] Filtro "Desativados" → "Ativar": volta com os mesmos contatos e épocas.

## 10. Banco (SQL Editor, opcional)

- [ ] `select count(*) from pg_proc where proname = 'registrar_entrada_estoque';` devolve **1** (a versão antiga de 7 argumentos foi removida).
- [ ] `update public.estoque_movimentos set parceiro_id = '<id>' where tipo = 'saida' and id = '<id>';` falha pelo check `estoque_mov_parceiro_entrada` (use dentro de `begin; … rollback;`).

## Resultado

| Seção | OK | Falhou | Observações |
|---|---|---|---|
| 1. Menu e acesso | | | |
| 2. Épocas | | | |
| 3. Cadastro | | | |
| 4. Prospecção | | | |
| 5. Entrada de estoque | | | |
| 6. Receita | | | |
| 7. Histórico | | | |
| 8. Filtros e exportação | | | |
| 9. Desativar/reativar | | | |
| 10. Banco | | | |
