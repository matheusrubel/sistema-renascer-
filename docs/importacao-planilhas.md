# Importação de planilhas

Guia para trazer dados de planilhas antigas para o sistema. **A execução depende do Instituto**: entregar as planilhas reais, limpar os dados com apoio técnico e aprovar a carga. Nada é importado sem homologação.

Modelos (só cabeçalhos) em [`modelos-importacao/`](modelos-importacao/): CSV em UTF-8, separador `;`, que abrem direto no Excel.

## 1. Formatos gerais
| Tipo | Formato | Exemplo |
|---|---|---|
| Data | `dd/mm/aaaa` | `05/03/2015` |
| Decimal e dinheiro | vírgula decimal, sem símbolo, sem separador de milhar | `1234,50` |
| Sim/Não | `Sim` ou `Não` | `Sim` |
| CPF/CNPJ | só números (11 ou 14 dígitos) | `12345678901` |
| Telefone | DDD + número, só números | `11999990000` |
| Listas na mesma célula | separadas por `,` | `alimentos, roupas` |
| Texto | sem fórmulas (células começando com `=`, `+`, `-` ou `@` são recusadas) | |

Campos vazios ficam em branco (não use "-", "0" ou "N/A").

## 2. Colunas por entidade
Obrigatórios em **negrito**.

### cadastros.csv (pessoas atendidas)
**codigo_familia** (código livre que liga à planilha de famílias), **nome_completo** (2 a 140 caracteres), **data_nascimento**, sexo (`Feminino`, `Masculino`, `Outro`, `Não informado`), cpf, rg, nis, telefone, telefone_whatsapp (Sim/Não), email, escola, serie_ano, turno (`Manhã`, `Tarde`, `Noite`, `Integral`), **forma_entrada** (`Procura espontânea`, `Busca ativa`, `Escola`, `Conselho Tutelar`, `Rede socioassistencial`, `Outra política pública`, `Outra instituição`), encaminhado_por, motivo_encaminhamento, situacao_prioritaria, data_entrada, status (`ativo` ou `inativo`; padrão `ativo`), observacoes_gerais.

Dados de saúde, atendimentos e documentos assinados **não** são importados por planilha: são registrados pela equipe técnica no sistema (sigilo e consentimento).

### familias_responsaveis.csv
Uma linha por responsável; a família se repete. **codigo_familia**, cep, logradouro, numero, complemento, **bairro**, municipio, estado (UF), ponto_referencia, telefone_familia, quantidade_moradores (inteiro > 0), responsavel_nome, responsavel_parentesco (`Mãe`, `Pai`, `Avó`…), responsavel_data_nascimento, responsavel_telefone, responsavel_whatsapp, responsavel_email, responsavel_trabalha (Sim/Não), responsavel_fonte_renda.

### estoque_itens_saldo_inicial.csv
**categoria**, **item**, **unidade** (`unidade`, `kg`, `g`, `litro`, `ml`, `pacote`, `caixa`, `fardo`, `lata`, `par`, `peça`), perecivel (Sim/Não), estoque_minimo, **quantidade_inicial**, validade (obrigatória se perecível), **data_contagem**, observacao. Cada linha vira uma entrada de "saldo inicial" (um lote por validade).

### parceiros.csv
**codigo_parceiro**, **tipo** (`empresa`, `pessoa`, `orgao_publico`, `outro`), **nome**, cpf_cnpj, endereco, cidade, tipos_doacao (`alimentos`, `roupas`, `dinheiro`, `servicos`, `outro`), epocas_doacao (nomes, separados por vírgula), etapa (`a_contatar`, `em_contato`, `proposta_enviada`, `parceiro`, `sem_interesse`), proximo_contato, observacoes.

### parceiro_contatos.csv
**codigo_parceiro**, **nome**, cargo, telefone, email, principal (Sim/Não; um por parceiro).

### projetos.csv
**nome**, finalidade, financiador, conta_banco, conta_agencia, conta_numero, valor_previsto, **inicio**, **fim**, situacao (`ativo`, `encerrado`, `arquivado`).

### saldo_inicial_projetos.csv
**projeto** (nome igual ao de projetos.csv), **data**, **valor** (> 0), conta_banco, conta_agencia, conta_numero, descricao. Cada linha vira uma **receita na categoria "Saldo anterior"**, com 100% de rateio no projeto, para que o saldo do sistema comece igual ao da planilha.

### bens_patrimoniais.csv
numero_antigo (guardado na observação; o sistema gera o número novo), **descricao**, **categoria**, **origem** (`compra`, `doacao`, `projeto`), projeto (obrigatório se origem = projeto), parceiro, valor_referencia, documento_numero, **data_entrada**, **localizacao**, situacao (`em_uso`, `guardado`, `manutencao`; padrão `em_uso`), responsavel, observacao.

## 3. Regras de limpeza
1. **Duplicados**: mesma pessoa com grafias diferentes (acentos, abreviações). Compare por nome + data de nascimento; parceiros por CPF/CNPJ ou nome.
2. **Nomes**: sem espaços duplos ou nas pontas; primeira letra maiúscula; sem apelidos entre parênteses.
3. **Datas**: converter textos como "março/2015" para dd/mm/aaaa; datas futuras de nascimento são erro.
4. **Categorias e listas**: padronizar com os valores aceitos acima (planilha de "de → para").
5. **Catálogos** (categorias de estoque, financeiras, de bens, locais, épocas): cadastrar antes no sistema com a grafia final.
6. **Dados desnecessários**: não importar colunas sem finalidade definida (minimização).
7. **Dados sensíveis**: a planilha original e as intermediárias ficam só em computador do Instituto e são apagadas após a aprovação da carga.

## 4. Procedimento
1. **Recebimento**: o Instituto entrega as planilhas e indica o responsável pela conferência.
2. **Limpeza**: preenchimento dos modelos com as regras da seção 3; lista de pendências devolvida ao Instituto.
3. **Homologação**: carga em um projeto Supabase de homologação (nunca direto em produção), por script que usa as mesmas funções de gravação do sistema (validações e permissões iguais às da tela).
4. **Conferência por amostra**: o Instituto confere no sistema de homologação pelo menos 10% dos registros (mínimo 20) e os totais (pessoas, famílias, saldo de estoque, saldo por projeto, quantidade de bens) contra as planilhas.
5. **Aprovação**: registro escrito da aprovação (data e responsável).
6. **Produção**: backup antes ([backup-incidentes.md](backup-incidentes.md)), carga, nova conferência dos totais e descarte seguro das planilhas intermediárias.

O script de carga ainda **não** foi escrito: ele depende das planilhas reais e é feito na etapa 3, a partir destes modelos.
