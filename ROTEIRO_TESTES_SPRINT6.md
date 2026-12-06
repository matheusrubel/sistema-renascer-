# Roteiro de testes — Sprint 6 (financeiro e projetos)

Use apenas dados fictícios. Marque cada item e anote o que falhar (tela, perfil, mensagem). Os valores em reais citados abaixo assumem que não há outros lançamentos nos projetos de teste.

## 0. Preparação

- [ ] Migration **020_financeiro_projetos.sql** aplicada no SQL Editor (depois da 019). Se a **021_parceiros_prospeccao.sql** também estiver aplicada, o lançamento de receita ganha o campo "Parceiro" (opcional).
- [ ] Janelas anônimas: Coordenação, Administrativo, Recepção e Psicologia.
- [ ] Um PDF pequeno, um arquivo `.docx` qualquer e um arquivo com mais de 5 MB, para testar os anexos.

## 1. Menu e acesso

- [ ] **Coordenação e Administrativo:** o menu mostra "Financeiro e projetos". A página tem as abas Painel, Lançamentos, Projetos, Relatórios e "Contas, centros e categorias".
- [ ] **Recepção, Psicologia, Serviço social e Educador:** o menu **não** mostra; abrir `/financeiro` mostra "Seu perfil não acessa o financeiro."

## 2. Cadastros (Coordenação)

- [ ] Aba "Contas, centros e categorias": o aviso diz que as categorias e os centros iniciais são de teste.
- [ ] "Nova conta" e "Salvar conta" sem preencher nada mostra "Informe o banco.".
- [ ] Cadastrar a conta **Conta do termo (teste)**, Banco Fictício, agência 0001, conta 12345-6. Aparece "Conta “Conta do termo (teste)” cadastrada.".
- [ ] Repetir o mesmo banco, agência e conta (mesmo com maiúsculas ou espaços diferentes) mostra "Já existe esta conta cadastrada.".
- [ ] Adicionar o centro de custo **Cultura (teste)**. Repetir "cultura (teste)" mostra "Já existe um centro de custo com este nome.".
- [ ] Adicionar a categoria de despesa **Transporte (teste)**. Renomear, desativar (com confirmação) e reativar funcionam.
- [ ] O ícone "Histórico" de um centro ou de uma categoria mostra o cadastro e as alterações, com quem fez e quando.

## 3. Projetos (Coordenação)

- [ ] "Novo projeto": **Projeto Teste A**, financiador "Fundo Fictício", conta "Conta do termo (teste)", previsto **10.000,00**, início 60 dias atrás, fim **daqui a 45 dias**. Salvar.
- [ ] "Novo projeto": **Projeto B**, sem conta e sem valor previsto, fim daqui a 200 dias.
- [ ] Repetir o nome "projeto teste a" mostra "Já existe um projeto com este nome.". Um fim anterior ao início mostra "O fim da vigência não pode ser antes do início.".

## 4. Lançamentos (Coordenação)

- [ ] "Novo lançamento" → **Receita**, valor 5.000,00, categoria "Doação em dinheiro", projeto A. A conta vem preenchida com a do projeto. Aparece "Receita de R$ 5.000,00 registrada.".
- [ ] "Novo lançamento" → **Despesa** de 1.000,00, categoria "Material de consumo", documento "NF 123". Rateio "Por percentual": A / Pedagógico **70**; "Adicionar parcela": B / Administrativo **20**. O rodapé mostra "Soma: 90% (faltam 10%)" em vermelho e o botão "Registrar lançamento" fica desabilitado.
- [ ] Mudar para 40 mostra "Soma: 110% (passou 10%)". Mudar para **30** mostra "Soma: 100%" e libera o botão.
- [ ] Ao registrar, aparece a confirmação "Despesa maior que o saldo" (B ainda não tem saldo); confirmar. Aparece "Despesa de R$ 1.000,00 registrada.". A lista mostra "A / Pedagógico 70% · B / Administrativo 30%".
- [ ] Modo "Por valor" num total de 1.000,00 com 400 + 500 mostra "Soma: R$ 900,00 de R$ 1.000,00" e não deixa salvar.
- [ ] Uma data futura não é aceita, e uma data fora da vigência do projeto pede confirmação ("A data está fora da vigência de …").

## 5. Painel

- [ ] O Projeto Teste A mostra Recebido R$ 5.000,00 (50%), Executado R$ 700,00 (7%), **Saldo R$ 4.300,00**, "faltam 45 dias" e o selo amarelo "Termina em breve com saldo".
- [ ] O card amarelo "Terminam em até 60 dias com saldo" conta 1 e cita o Projeto Teste A. O Projeto B mostra saldo negativo em vermelho e "Sem valor previsto".
- [ ] (Banco, opcional) Para simular uma vigência vencida: `update public.fin_projetos set fim = current_date - 1 where nome = 'Projeto Teste A';`. O projeto passa para o card vermelho "Vigência encerrada com saldo". Volte a data depois.

## 6. Comprovantes

- [ ] Na linha da despesa, "Anexar comprovante" com o PDF mostra "Comprovante “….pdf” anexado.".
- [ ] Um `.docx` mostra "Formato não aceito (…). Use PDF, JPG, PNG."; o arquivo de mais de 5 MB mostra "O arquivo … passa de 5 MB.".
- [ ] "Ver detalhes" mostra o rateio (700,00 e 300,00) e o comprovante. "Baixar comprovante" baixa o PDF.

## 7. Estorno

- [ ] "Estornar" na despesa abre a pergunta "O estorno cria um lançamento inverso; o original é mantido.". Sem motivo o botão fica desabilitado. Com o motivo "Lançamento em duplicidade (teste)", aparece "Lançamento nº N estornado.".
- [ ] A linha original fica riscada, com o selo "estornado" e sem o botão "Estornar". Aparece a linha "Estorno: …" com o selo "Estorno do nº N".
- [ ] No Painel, o saldo de A volta a **R$ 5.000,00**.

## 8. Bazar

- [ ] Em "Estoque e doações" (Recepção), registrar uma saída para "Bazar / venda" com valor **20,00**.
- [ ] Em Lançamentos (Coordenação), o botão mostra "Lançar bazar (1)". O modal lista a venda marcada, pré-seleciona a categoria "Bazar" e mostra o total. Escolher o projeto A e clicar em "Lançar R$ 20,00". Aparece "Receita de R$ 20,00 lançada no projeto Projeto Teste A.".
- [ ] O botão volta a "Lançar bazar (0)" e o modal mostra "Nenhuma venda do bazar com valor aguardando lançamento.".
- [ ] Estornar a receita do bazar faz a venda voltar para "Lançar bazar (1)".

## 9. Situação do projeto

- [ ] Em Projetos, "Encerrar" o Projeto B pede o motivo e avisa que "O saldo de R$ … permanece registrado; o projeto não recebe novos lançamentos.".
- [ ] No "Novo lançamento", B não aparece no seletor de projeto (nem na receita nem no rateio da despesa).
- [ ] "Arquivar" B: o projeto sai do filtro padrão e aparece em "Arquivados". "Desarquivar" volta para "Encerrado". "Reabrir" volta para "Ativo".
- [ ] "Histórico" de B mostra as mudanças de situação (de → para, motivo, quem e quando) e as alterações do cadastro.
- [ ] Editar o nome de A e abrir o "Histórico": aparece "Nome: antigo → novo".

## 10. Relatórios

- [ ] Em Projetos, "Prestação de contas" do Projeto Teste A abre a aba Relatórios filtrada pelo projeto e pelo período da vigência.
- [ ] O "Resumo por projeto" bate com o Painel (com o estorno, a despesa anulada não conta). "Por centro de custo", "Por categoria", "Por mês" e "Lançamentos detalhados" aparecem. Desmarcar uma seção esconde essa seção.
- [ ] "Exportar Excel" baixa um `.xlsx` com uma aba "Informações" (título e filtros) e uma aba por seção. "Imprimir" abre a janela com o título "Instituto de Ação Social Renascer · Prestação de contas".
- [ ] Na aba Lançamentos, "Exportar Excel" e "Imprimir" também funcionam. Com o filtro por projeto, aparece "no filtro: R$ …" nas despesas rateadas.

## 11. Administrativo

- [ ] Com o perfil Administrativo, repetir um lançamento e um estorno, e confirmar que o Painel e os Relatórios abrem normalmente.

## Resultado

| Seção | OK | Falhou | Observações |
|---|---|---|---|
| 1. Menu e acesso | | | |
| 2. Cadastros | | | |
| 3. Projetos | | | |
| 4. Lançamentos | | | |
| 5. Painel | | | |
| 6. Comprovantes | | | |
| 7. Estorno | | | |
| 8. Bazar | | | |
| 9. Situação do projeto | | | |
| 10. Relatórios | | | |
| 11. Administrativo | | | |
