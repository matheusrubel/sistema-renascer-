"use client";

import { Plus, Trash2 } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import type { CentroCusto, ModoRateio, ProjetoFin, RateioEntrada } from "../../src/supabase";
import { moeda } from "../estoque/comum";
import { centavos, paraNumero } from "./comum";

export type LinhaRateio = { chave: string; projetoId: string; centroCustoId: string; percentual: string; valor: string };

let sequencia = 0;
export const novaLinhaRateio = (percentual = ""): LinhaRateio => ({ chave: `r${++sequencia}`, projetoId: "", centroCustoId: "", percentual, valor: "" });

const pctTexto = (n: number) => `${Number(n.toFixed(4)).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;

/** Soma ao vivo das parcelas: texto do rodapé e se a soma já fecha com o total (100% ou o valor do lançamento). */
export function resumoRateio(modo: ModoRateio, linhas: LinhaRateio[], total: number): { fechado: boolean; texto: string } {
  if (modo === "percentual") {
    const soma = linhas.reduce((s, l) => s + (paraNumero(l.percentual) || 0), 0);
    const dif = Math.round((100 - soma) * 10000) / 10000;
    const validos = linhas.every((l) => { const p = paraNumero(l.percentual); return p > 0 && p <= 100; });
    return { fechado: validos && dif === 0, texto: `Soma: ${pctTexto(soma)}${dif > 0 ? ` (faltam ${pctTexto(dif)})` : dif < 0 ? ` (passou ${pctTexto(-dif)})` : ""}` };
  }
  const soma = linhas.reduce((s, l) => s + (centavos(paraNumero(l.valor)) || 0), 0);
  const validos = linhas.every((l) => paraNumero(l.valor) > 0);
  return { fechado: validos && total > 0 && soma === centavos(total), texto: `Soma: ${moeda(soma / 100)} de ${moeda(total > 0 ? total : 0)}` };
}

/** Mesmas regras do banco, na mesma ordem; devolve a primeira mensagem de erro ou "". */
export function validarRateio(modo: ModoRateio, linhas: LinhaRateio[], total: number, projetos: ProjetoFin[]): string {
  if (!linhas.length) return "Distribua a despesa entre ao menos um projeto.";
  if (linhas.some((l) => !l.projetoId)) return "Informe o projeto de cada parcela.";
  if (linhas.some((l) => !l.centroCustoId)) return "Informe o centro de custo de cada parcela.";
  const vistos = new Set<string>();
  for (const l of linhas) {
    const chave = `${l.projetoId}|${l.centroCustoId}`;
    if (vistos.has(chave)) return `O projeto "${projetos.find((p) => p.id === l.projetoId)?.nome ?? ""}" aparece repetido no rateio com o mesmo centro de custo.`;
    vistos.add(chave);
  }
  if (modo === "percentual") {
    if (linhas.some((l) => { const p = paraNumero(l.percentual); return !(p > 0 && p <= 100); })) return "Cada percentual deve ser maior que zero e no máximo 100.";
    const soma = linhas.reduce((s, l) => s + paraNumero(l.percentual), 0);
    if (Math.round(soma * 10000) !== 1000000) return `Os percentuais somam ${pctTexto(soma)}; devem somar 100%.`;
  } else {
    if (linhas.some((l) => !(paraNumero(l.valor) > 0))) return "Cada parcela deve ser maior que zero.";
    const soma = linhas.reduce((s, l) => s + centavos(paraNumero(l.valor)), 0);
    if (soma !== centavos(total)) return `As parcelas somam ${moeda(soma / 100)}; devem somar o valor total de ${moeda(total)}.`;
  }
  return "";
}

/** Valor de cada parcela, com a mesma regra do banco (a última recebe a diferença). */
export function valoresDasParcelas(modo: ModoRateio, linhas: LinhaRateio[], total: number): number[] {
  if (modo === "valor") return linhas.map((l) => centavos(paraNumero(l.valor)) / 100);
  let acumulado = 0;
  return linhas.map((l, i) => {
    const parcela = i < linhas.length - 1 ? Math.round(total * paraNumero(l.percentual)) / 100 : (centavos(total) - centavos(acumulado)) / 100;
    acumulado += parcela;
    return parcela;
  });
}

export const paraEntrada = (modo: ModoRateio, linhas: LinhaRateio[]): RateioEntrada[] => linhas.map((l) => ({
  projetoId: l.projetoId, centroCustoId: l.centroCustoId || null,
  ...(modo === "percentual" ? { percentual: paraNumero(l.percentual) } : { valor: centavos(paraNumero(l.valor)) / 100 }),
}));

/** Editor das parcelas da despesa: projeto, centro de custo e percentual ou valor, com a soma ao vivo. */
export function RateioEditor({ modo, aoMudarModo, linhas, aoMudar, total, projetos, centros }: {
  modo: ModoRateio; aoMudarModo: (m: ModoRateio) => void; linhas: LinhaRateio[]; aoMudar: (l: LinhaRateio[]) => void;
  total: number; projetos: ProjetoFin[]; centros: CentroCusto[];
}) {
  const resumo = resumoRateio(modo, linhas, total);
  const alterar = (chave: string, campos: Partial<LinhaRateio>) => aoMudar(linhas.map((l) => (l.chave === chave ? { ...l, ...campos } : l)));
  const botaoModo = (m: ModoRateio, rotulo: string) => <button type="button" aria-pressed={modo === m} onClick={() => aoMudarModo(m)}
    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${modo === m ? "bg-[#332652] text-white" : "text-[#574778] hover:bg-[#f0ecf7]"}`}>{rotulo}</button>;

  return <fieldset className="rounded-xl border border-[#e3ddeb] p-4">
    <legend className="px-1 text-sm font-medium">Rateio entre projetos</legend>
    <div role="group" aria-label="Modo do rateio" className="inline-flex gap-1 rounded-xl bg-[#f6f3fa] p-1">{botaoModo("percentual", "Por percentual")}{botaoModo("valor", "Por valor")}</div>
    <div className="mt-3 space-y-2">
      {linhas.map((l, i) => <div key={l.chave} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_8rem_auto]">
        <label className="text-sm">Projeto{i > 0 && <span className="sr-only"> da parcela {i + 1}</span>}<select value={l.projetoId} onChange={(e) => alterar(l.chave, { projetoId: e.target.value })}>
          <option value="">Selecione</option>{projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <label className="text-sm">Centro de custo<select value={l.centroCustoId} onChange={(e) => alterar(l.chave, { centroCustoId: e.target.value })}>
          <option value="">Selecione</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        {modo === "percentual"
          ? <label className="text-sm">Percentual (%)<input inputMode="decimal" value={l.percentual} placeholder="Ex.: 70" onChange={(e) => alterar(l.chave, { percentual: e.target.value })} /></label>
          : <label className="text-sm">Valor (R$)<input inputMode="decimal" value={l.valor} placeholder="Ex.: 700,00" onChange={(e) => alterar(l.chave, { valor: e.target.value })} /></label>}
        <div className="pb-1"><BotaoIcone rotulo="Remover parcela" icone={<Trash2 size={16} />} tom="perigo" desabilitado={linhas.length <= 1} aoClicar={() => aoMudar(linhas.filter((x) => x.chave !== l.chave))} /></div>
      </div>)}
    </div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="btn btn-secundario" onClick={() => aoMudar([...linhas, novaLinhaRateio()])}><Plus size={15} />Adicionar parcela</button>
      <p aria-live="polite" data-soma-rateio className={`text-sm font-medium ${resumo.fechado ? "text-[#2b6038]" : "text-[#9a2f2f]"}`}>{resumo.texto}</p>
    </div>
  </fieldset>;
}
