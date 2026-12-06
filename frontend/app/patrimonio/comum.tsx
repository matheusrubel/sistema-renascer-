"use client";

import { SITUACOES_BEM, type BemLista, type CategoriaBem, type LocalBem, type ProjetoFin, type SituacaoBem } from "../../src/supabase";

/** Cadastros carregados pela página e repassados às abas. */
export type DadosPat = { categorias: CategoriaBem[]; locais: LocalBem[]; projetos: ProjetoFin[] };

/** O mínimo de um bem que a janela de movimentação precisa. */
export type BemResumo = Pick<BemLista, "id" | "numero" | "descricao" | "localizacao_id" | "localizacao" | "situacao">;

const CORES: Record<SituacaoBem, string> = {
  em_uso: "bg-[#e5f4e4] text-[#2b6038]",
  guardado: "bg-[#f3eef9] text-[#4b3b73]",
  manutencao: "bg-[#fbf4dc] text-[#6d5514]",
  baixado: "bg-[#f0ede8] text-gray-600",
};

export function SeloSituacao({ situacao }: { situacao: SituacaoBem }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${CORES[situacao]}`}>{SITUACOES_BEM[situacao]}</span>;
}

export const diasTexto = (dias: number) => `${dias} ${Number(dias) === 1 ? "dia" : "dias"}`;

/** Rótulos das colunas de pat_bens no histórico de alterações. */
export const ROTULOS_BEM: Record<string, string> = {
  numero: "Nº de patrimônio", descricao: "Descrição", categoria_id: "Categoria", origem: "Origem", projeto_id: "Projeto", parceiro_id: "Parceiro",
  lancamento_id: "Despesa da compra", valor_referencia: "Valor de referência", documento_numero: "Nº da NF/documento", data_entrada: "Data de entrada",
  localizacao_id: "Localização", situacao: "Situação", data_baixa: "Data da baixa", motivo_baixa: "Motivo da baixa", responsavel: "Responsável",
  observacao: "Observação", nome: "Nome", ativo: "Situação do cadastro",
};
