import type { CategoriaFin, CentroCusto, ContaFin, PainelFin, ProjetoFin } from "../../src/supabase";
import { hojeISO } from "../atividades/util";

/** Cadastros carregados pela página e repassados às abas. */
export type DadosFin = { contas: ContaFin[]; centros: CentroCusto[]; categorias: CategoriaFin[]; projetos: ProjetoFin[]; painel: PainelFin | null };

/** Aceita "1.234,56", "1234,56" e "1234.56". Devolve NaN quando não é número. */
export function paraNumero(texto: string): number {
  const limpo = texto.trim().replace(/\s|R\$/g, "");
  if (!limpo) return NaN;
  const normalizado = limpo.includes(",") ? limpo.replace(/\./g, "").replace(",", ".") : limpo;
  return /^-?\d+(\.\d+)?$/.test(normalizado) ? Number(normalizado) : NaN;
}

export const centavos = (valor: number) => Math.round(valor * 100);
export const percentualTexto = (valor: number | null | undefined) =>
  valor === null || valor === undefined ? "—" : `${Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;
export const inicioDoMes = () => `${hojeISO().slice(0, 8)}01`;
export const textoConta = (c: ContaFin) => `${c.descricao} (${c.banco} · ag. ${c.agencia} · c/c ${c.conta})`;
export const mesTexto = (mes: string) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(a, m - 1, 15).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
};
