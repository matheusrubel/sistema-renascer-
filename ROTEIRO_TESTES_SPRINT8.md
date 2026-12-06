# Roteiro de testes — Sprint 8 (inventário patrimonial)

Use apenas dados fictícios. Marque cada item e anote o que falhar (tela, perfil, mensagem).

## 0. Preparação

- [ ] Migration **022_patrimonio.sql** aplicada no SQL Editor (depois da 020 financeiro e da 021 parceiros).
- [ ] No Financeiro, existe ao menos um projeto (ex.: **Projeto A**) e uma despesa lançada. Em Parceiros e doadores, existe ao menos um parceiro (ex.: **Mercado Fictício**).
- [ ] Um arquivo PDF pequeno (até 5 MB) para fazer de nota fiscal.
- [ ] Janelas anônimas: Coordenação, Administrativo e Recepção (se possível, também Psicologia e Educador).

## 1. Menu e acesso

- [ ] **Coordenação e Administrativo:** o menu mostra "Patrimônio" e `/patrimonio` abre com as abas "Bens", "Conferência", "Relatórios" e "Categorias e locais".
- [ ] **Recepção, Psicologia, Serviço social e Educador:** o menu **não** mostra "Patrimônio". Abrir `/patrimonio` mostra "Seu perfil não acessa o patrimônio."

## 2. Categorias e locais (Coordenação)

- [ ] Aba "Categorias e locais": aparecem as categorias Mobiliário, Eletrônicos e informática, Eletrodomésticos, Material esportivo e Instrumentos musicais, e os locais Recepção, Sala 1, Cozinha e Almoxarifado (dados de teste).
- [ ] "Adicionar" com o nome vazio mostra "Informe o nome da categoria."
- [ ] Criar a categoria **Brinquedos** e o local **Sala 2** (com descrição). Repetir "brinquedos" mostra "Já existe uma categoria com este nome."
- [ ] Renomear, editar a descrição do local e desativar/reativar funcionam (a desativação pede confirmação). Local e categoria desativados somem dos formulários de bem.
- [ ] O ícone de relógio mostra o histórico de alterações da categoria e do local.

## 3. Cadastro de bens (Coordenação)

- [ ] "Novo bem" e "Cadastrar bem" com tudo vazio mostra "Informe a descrição do bem."
- [ ] Bem 1 — **compra**: "Notebook de teste", categoria Eletrônicos e informática, projeto (opcional) vazio, despesa da compra escolhida na lista, valor **1.250,50**, NF "NF 4567", anexo do PDF, data de entrada de hoje, local **Sala 1**, situação Em uso. A mensagem mostra "Bem cadastrado com o número de patrimônio 0000N. Documento anexado."
- [ ] Bem 2 — **projeto**: sem escolher o projeto mostra "Informe o projeto de origem."; escolha o **Projeto A**, valor 800, local Sala 1. O número é o anterior + 1.
- [ ] Bem 3 — **doação**: buscar o parceiro pelo nome, escolher e ver "Doado por …"; local **Sala 2**, situação Guardado, valor 150.
- [ ] A lista mostra nº (5 dígitos), descrição, categoria, local, situação (selo colorido), origem/projeto/parceiro, valor e entrada.
- [ ] Data de entrada futura não é aceita.
- [ ] "Editar" no bem 1: local e situação aparecem só como texto, com a dica "Use Transferir/Mudar situação". Mudar a descrição e salvar mostra "Bem 0000N atualizado."; o relógio (histórico) mostra a descrição antiga e a nova.
- [ ] Busca por descrição, pelo número (com ou sem zeros à esquerda: 00012 ou 12) e pelo número da NF.

## 4. Transferência e situação (Coordenação ou Administrativo)

- [ ] "Transferir" no bem 1: o local atual não aparece na lista. Sem motivo mostra "Informe o motivo." Com Sala 2 e motivo: "Bem 0000N transferido para Sala 2."
- [ ] "Mudar situação" → Em manutenção (motivo "Teclado com defeito"), depois → Em uso (motivo "Voltou do conserto").
- [ ] Uma data anterior à última movimentação mostra "A data não pode ser anterior à última movimentação (dd/mm/aaaa)."

## 5. Ficha do bem

- [ ] "Ver ficha" no bem 1 mostra os dados, "Tempo no Instituto: N dias", o tempo por local com os períodos, a linha do tempo (entrada, transferência, duas mudanças de situação, com motivo e quem registrou), o documento e as conferências.
- [ ] "Baixar documento" baixa o PDF anexado.
- [ ] "Imprimir ficha" abre a janela de impressão com a ficha.
- [ ] "Anexar documento" (clipe) na lista anexa outro PDF/JPG/PNG; um arquivo de outro tipo ou maior que 5 MB é recusado.

## 6. Conferência por local

- [ ] Aba "Conferência", local **Sala 2**, data de hoje: aparecem os bens 1 e 3 (o bem 2 está na Sala 1). Um local sem bens mostra "Nenhum bem neste local."
- [ ] "Salvar conferência" sem marcar nada mostra "Marque ao menos um bem."
- [ ] "Marcar todos como encontrados", trocar o bem 3 para "Não encontrado", observação "Conferência de teste" e salvar: "… salva: 1 encontrado, 1 não encontrado." O bem 3 aparece destacado em "Não encontrados nesta conferência".
- [ ] Salvar de novo no mesmo dia (mudando uma marcação) atualiza a conferência, sem duplicar ("Já conferido nesta data por …").
- [ ] Na aba Bens, o bem 3 mostra o selo "não encontrado em dd/mm/aaaa".

## 7. Baixa e reativação

- [ ] Na conferência, "Registrar baixa (furto/perda)" no bem 3 abre a baixa com Furto/perda já escolhido. Sem motivo em texto mostra "Informe o motivo." e não chega à confirmação.
- [ ] Com o motivo, aparece a confirmação "O bem sai do inventário ativo. O histórico é mantido."; confirmar mostra "Bem 0000N baixado (furto/perda)." e o bem sai da conferência.
- [ ] Na aba Bens, "Dar baixa" sem escolher o motivo da baixa mostra "Escolha o motivo da baixa."
- [ ] O bem baixado some da lista padrão; com Situação "Todas, inclusive baixados" ele aparece como Baixado, com motivo e data, e só tem as ações Ver ficha, Reativar, Anexar documento e Histórico (sem Editar, Transferir ou Mudar situação).
- [ ] "Reativar" com situação, local e motivo: "Bem 0000N reativado em …". A ficha mostra a baixa e a reativação na linha do tempo, e o tempo por local não conta o período em que ficou baixado.

## 8. Relatórios e exportação

- [ ] Aba "Relatórios": totais (quantidade e valor de referência) por categoria, origem, projeto, localização e situação, mais a lista de bens. Com "Todas, inclusive baixados" a situação "Baixado" aparece.
- [ ] Os totais de cada seção batem com a lista (bens sem valor contam R$ 0,00). Ex.: com os 3 bens acima, R$ 2.200,50.
- [ ] Desmarcar seções em "Seções do relatório" tira a seção da tela, do Excel e da impressão.
- [ ] "Exportar Excel" baixa `relatorio-patrimonial.xlsx` (uma aba por seção); "Imprimir" abre o relatório; "Imprimir etiquetas" abre as etiquetas com número e descrição.
- [ ] Na aba Bens, "Exportar Excel" baixa `inventario-patrimonial.xlsx` e "Imprimir" abre a lista com os filtros aplicados.
- [ ] Atenção: mudar dois filtros muito rápido pode, às vezes, deixar na tela o resultado do filtro anterior (anote se acontecer).

## 9. Administrativo

- [ ] O Administrativo vê os mesmos bens, cadastra, movimenta, confere e gera relatórios.

## 10. Banco (opcional, SQL Editor)

- [ ] Como usuário comum, `update public.pat_bens …` ou `delete from public.pat_movimentacoes …` pela API são negados (só as funções gravam).
- [ ] Um documento registrado não pode ser apagado do bucket `patrimonio-privado`.

## Resultado

| Seção | OK | Falhou | Observações |
|---|---|---|---|
| 1. Menu e acesso | | | |
| 2. Categorias e locais | | | |
| 3. Cadastro de bens | | | |
| 4. Transferência e situação | | | |
| 5. Ficha do bem | | | |
| 6. Conferência | | | |
| 7. Baixa e reativação | | | |
| 8. Relatórios e exportação | | | |
| 9. Administrativo | | | |
| 10. Banco | | | |
