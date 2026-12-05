"use client";

import { dataBR } from "../atividades/util";
import { SITUACOES_PROJETO, type PainelFin, type ProjetoPainel } from "../../src/supabase";
import { moeda } from "../estoque/comum";
import { percentualTexto } from "./comum";

export function vigenciaTexto(p: Pick<ProjetoPainel, "dias_para_fim">) {
  const d = p.dias_para_fim;
  if (d > 1) return `faltam ${d} dias`;
  if (d === 1) return "termina amanhã";
  if (d === 0) return "termina hoje";
  return d === -1 ? "encerrou há 1 dia" : `encerrou há ${-d} dias`;
}

export function SeloAlerta({ alerta }: { alerta: ProjetoPainel["alerta"] }) {
  if (alerta === "termina_em_breve") return <span className="rounded-full bg-[#fbf4dc] px-2 py-0.5 text-xs text-[#6d5514]">Termina em breve com saldo</span>;
  if (alerta === "vencido_com_saldo") return <span className="rounded-full bg-[#fbebeb] px-2 py-0.5 text-xs text-[#9a2f2f]">Vigência encerrada com saldo</span>;
  return null;
}

/** Cards de alerta e tabela de projetos ativos e encerrados com saldo e execução. */
export function Painel({ painel }: { painel: PainelFin | null }) {
  if (!painel) return <p className="text-sm text-gray-500">Carregando…</p>;
  const terminam = painel.projetos.filter((p) => p.alerta === "termina_em_breve");
  const vencidos = painel.projetos.filter((p) => p.alerta === "vencido_com_saldo");
  const visiveis = painel.projetos.filter((p) => p.situacao !== "arquivado");

  return <section>
    <div className="grid gap-3 sm:grid-cols-3">
      <article className={`rounded-2xl border p-4 ${terminam.length ? "border-[#e6d28a] bg-[#fbf4dc]" : "border-[#eee9e2] bg-white"}`}>
        <p className="text-sm text-gray-600">Terminam em até 60 dias com saldo</p><p className="mt-1 text-2xl font-semibold">{terminam.length}</p>
        {terminam.length > 0 && <p className="mt-1 text-xs text-[#6d5514]">{terminam.map((p) => p.nome).join(", ")}</p>}</article>
      <article className={`rounded-2xl border p-4 ${vencidos.length ? "border-[#e8b4b4] bg-[#fdf0f0]" : "border-[#eee9e2] bg-white"}`}>
        <p className="text-sm text-gray-600">Vigência encerrada com saldo</p><p className="mt-1 text-2xl font-semibold">{vencidos.length}</p>
        {vencidos.length > 0 && <p className="mt-1 text-xs text-[#9a2f2f]">{vencidos.map((p) => p.nome).join(", ")}</p>}</article>
      <article className="rounded-2xl border border-[#eee9e2] bg-white p-4">
        <p className="text-sm text-gray-600">Saldo total dos projetos ativos</p><p className="mt-1 text-2xl font-semibold">{moeda(painel.totais?.saldo_ativos ?? 0)}</p>
        <p className="mt-1 text-xs text-gray-500">{painel.totais?.projetos_ativos ?? 0} projeto(s) ativo(s)</p></article>
    </div>

    <div className="mt-5 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr>
          <th className="p-4">Projeto</th><th className="p-4">Vigência</th><th className="p-4 text-right">Previsto</th><th className="p-4 text-right">Recebido</th>
          <th className="p-4 text-right">Executado</th><th className="p-4 text-right">Saldo</th><th className="w-40 p-4">Executado / previsto</th>
        </tr></thead>
        <tbody>
          {visiveis.map((p) => {
            const pct = p.executado_pct === null ? null : Number(p.executado_pct);
            return <tr key={p.id} className="border-t border-[#f0ede8]">
              <td className="p-4"><span className="font-medium">{p.nome}</span>{p.situacao !== "ativo" && <span className="ml-2 text-xs text-gray-500">{SITUACOES_PROJETO[p.situacao]}</span>}
                {p.financiador && <span className="block text-xs text-gray-500">{p.financiador}</span>}
                {p.alerta && <span className="mt-1 block"><SeloAlerta alerta={p.alerta} /></span>}</td>
              <td className="p-4">{dataBR(p.inicio)} a {dataBR(p.fim)}<span className="block text-xs text-gray-500">{vigenciaTexto(p)}</span></td>
              <td className="p-4 text-right">{moeda(p.valor_previsto)}</td>
              <td className="p-4 text-right">{moeda(p.receitas)}{p.recebido_pct !== null && <span className="block text-xs text-gray-500">{percentualTexto(p.recebido_pct)}</span>}</td>
              <td className="p-4 text-right">{moeda(p.despesas)}{pct !== null && <span className="block text-xs text-gray-500">{percentualTexto(pct)}</span>}</td>
              <td className={`p-4 text-right font-medium ${Number(p.saldo) < 0 ? "text-[#9a2f2f]" : ""}`}>{moeda(p.saldo)}</td>
              <td className="p-4">{pct === null ? <span className="text-xs text-gray-400">Sem valor previsto</span> :
                <div className="h-2 overflow-hidden rounded-full bg-[#f0ede8]" title={percentualTexto(pct)}>
                  <div className={`h-full rounded-full ${pct > 100 ? "bg-[#9a2f2f]" : "bg-[#8b6f48]"}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></div>}</td>
            </tr>;
          })}
          {!visiveis.length && <tr><td colSpan={7} className="p-10 text-center text-gray-500">Nenhum projeto cadastrado. Cadastre em “Projetos”.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
