# Roteiro de testes — Sprint 5 (estoque, doações e bazar)

Use apenas dados fictícios. Marque cada item e anote o que falhar (tela, perfil, mensagem).

## 0. Preparação

- [ ] Migrations **018_estoque_doacoes.sql** e **019_corrigir_mensagens_estoque.sql** aplicadas no SQL Editor (depois da 017).
- [ ] Janelas anônimas: Coordenação (ou Administrativo), Recepção e Psicologia.

## 1. Menu e acesso

- [ ] **Coordenação, Administrativo e Recepção:** o menu mostra "Estoque e doações".
- [ ] **Psicologia, Serviço social e Educador:** o menu **não** mostra; abrir `/estoque` mostra "Seu perfil não acessa o estoque".
- [ ] **Recepção:** não vê a aba "Itens, categorias e destinos" nem o botão "Conferir" nos lotes.

## 2. Cadastros (Coordenação)

- [ ] Aba "Itens, categorias e destinos": categorias e destinos iniciais aparecem (são de teste).
- [ ] "Novo item": **Arroz 5 kg**, categoria Alimentos, unidade pacote, **Perecível**, estoque mínimo 5. Salvar.
- [ ] "Novo item": **Camiseta infantil**, categoria Roupas e calçados, unidade peça, não perecível.
- [ ] Repetir o nome "arroz 5 kg" mostra "Já existe um item com este nome".
- [ ] Criar a categoria **Material escolar** e o destino **Feira solidária** (tipo Bazar / venda). Renomear e desativar/reativar funcionam.
- [ ] Mudar o alerta de validade para 45 dias e voltar para 30.

## 3. Entradas (Recepção)

- [ ] Aba "Saldo e validade", ícone de entrada no **Arroz**: sem validade mostra "Informe a validade: este item é perecível".
- [ ] Entrada de **10** pacotes, validade daqui a 20 dias, origem Empresa, doador "Empresa Fictícia". O saldo vira 10 e o card "Vencem em até 30 dias" conta o arroz.
- [ ] Nova entrada de **5** pacotes, validade daqui a 6 meses. Saldo 15, 2 lotes.
- [ ] Entrada de **20** camisetas (não pede validade), origem Campanha "Campanha de Inverno".
- [ ] Data futura na entrada não é aceita.

## 4. Saídas (Recepção)

- [ ] Saída de **3** pacotes de arroz, destino **Doação a família**, buscar e escolher uma pessoa do cadastro. Em "Lotes", o lote que vence antes caiu para 7.
- [ ] Saída de **4** camisetas, destino **Bazar / venda**, valor 20,00.
- [ ] Saída para **Descarte** sem motivo mostra "Informe o motivo do descarte".
- [ ] Saída maior que o saldo mostra "Saldo insuficiente".

## 5. Conferência (Coordenação)

- [ ] Ícone "Lotes e conferência" do arroz → "Conferir" no primeiro lote, quantidade contada 6, justificativa "Contagem de teste". Mostra "Saldo ajustado em -1".
- [ ] Sem justificativa não ajusta.

## 6. Movimentações e relatório

- [ ] Aba "Movimentações": aparecem as entradas, saídas e o ajuste do mês, com quem registrou.
- [ ] Os cards de resumo mostram as saídas por destino e "R$ 20,00 arrecadados" no bazar.
- [ ] Filtros por tipo, item e destino funcionam.
- [ ] "Exportar CSV" baixa a planilha; "Imprimir" abre o relatório.

## 7. Validade e mínimo

- [ ] Se o saldo de um item ficar abaixo do mínimo, ele aparece no card "Abaixo do estoque mínimo".
- [ ] (Banco) Para simular vencido: no SQL Editor, `update public.estoque_lotes set validade = current_date - 1 where id = '<id do lote>';` — o item aparece em "Itens com lote vencido"; uma saída para família não usa esse lote; uma saída para Descarte (com motivo) usa.

## Resultado

| Seção | OK | Falhou | Observações |
|---|---|---|---|
| 1. Menu e acesso | | | |
| 2. Cadastros | | | |
| 3. Entradas | | | |
| 4. Saídas | | | |
| 5. Conferência | | | |
| 6. Movimentações | | | |
| 7. Validade e mínimo | | | |
