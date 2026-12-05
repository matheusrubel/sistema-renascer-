"use client";

import { useEffect, useState } from "react";
import { dataBR } from "../atividades/util";
import { campanhaDetalhe, type CampanhaPainel, type DetalheCampanha } from "../../src/supabase";
import { Janela, moeda, qtd } from "../estoque/comum";
import { SeloSituacao, percentualCampanha, prazoTexto } from "./painel";

/** Detalhe da campanha: dados, resumo do painel e as listas de receitas e de entradas de estoque ligadas. */
export function DetalheCampanhaJanela({ campanhaId, resumo, hoje, token, aoFechar, aoEditar }: {
  campanhaId: string; resumo: CampanhaPainel | null; hoje: string; token: string; aoFechar: () => void; aoEditar: () => void;
}) {
  const [detalhe, setDetalhe] = useState<DetalheCampanha | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    campanhaDetalhe(campanhaId, token).then((d) => { if (ativo) setDetalhe(d); }).catch((e) => { if (ativo) setErro((e as Error).message); });
    return () => { ativo = false; };
  }, [campanhaId, token]);

  const c = detalhe?.campanha;
  return <Janela titulo={c ? `Campanha · ${c.nome}` : "Campanha"} aoFechar={aoFechar} larga>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {!detalhe && !erro && <p className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {c && <>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-gray-600">
        <SeloSituacao situacao={c.situacao} /><span>{dataBR(c.inicio)} a {dataBR(c.fim)}</span>
        {resumo && <span>· {prazoTexto(resumo, hoje)}</span>}{c.responsavel && <span>· Responsável: {c.responsavel}</span>}
      </div>
      {c.descricao && <p className="mt-2 text-sm">{c.descricao}</p>}
      {resumo && <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-4">
        <div className="rounded-xl bg-[#faf9f7] p-3"><dt className="text-xs text-gray-500">Meta</dt><dd className="font-semibold">{moeda(resumo.meta)}</dd></div>
        <div className="rounded-xl bg-[#faf9f7] p-3"><dt className="text-xs text-gray-500">Receitas</dt><dd className="font-semibold">{moeda(resumo.receitas)}</dd></div>
        <div className="rounded-xl bg-[#faf9f7] p-3"><dt className="text-xs text-gray-500">Itens (valor estimado)</dt><dd className="font-semibold">{moeda(resumo.itens_estimado)}</dd></div>
        <div className="rounded-xl bg-[#f3eef9] p-3"><dt className="text-xs text-[#4b3b73]">Arrecadado</dt><dd className="font-semibold text-[#332652]">{moeda(resumo.arrecadado)} ({percentualCampanha(resumo.percentual)})</dd></div>
      </dl>}

      <h3 className="mt-5 font-semibold">Receitas no financeiro</h3>
      {detalhe.receitas.length ? <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
        <thead className="text-xs text-gray-500"><tr><th className="py-1.5">Data</th><th className="py-1.5">Nº</th><th className="py-1.5">Descrição</th><th className="py-1.5">Parceiro</th><th className="py-1.5 text-right">Valor</th></tr></thead>
        <tbody>{detalhe.receitas.map((r) => <tr key={r.id} className="border-t border-[#f0ede8]">
          <td className="py-2">{dataBR(r.data)}</td><td className="py-2 text-gray-500">{r.numero}</td>
          <td className="py-2"><span className={r.estornado ? "line-through decoration-gray-400" : ""}>{r.descricao}</span>
            {r.estornado && <span className="ml-2 rounded-full bg-[#f0ede8] px-2 py-0.5 text-xs text-gray-600">estornado</span>}
            {r.estorno_de_numero && <span className="ml-2 rounded-full bg-[#f3eef9] px-2 py-0.5 text-xs text-[#4b3b73]">estorno do nº {r.estorno_de_numero}</span>}</td>
          <td className="py-2">{r.parceiro ?? "—"}</td>
          <td className={`py-2 text-right ${Number(r.valor) < 0 ? "text-[#9a2f2f]" : ""}`}>{moeda(r.valor)}</td></tr>)}</tbody>
      </table></div> : <p className="mt-2 text-sm text-gray-500">Nenhuma receita ligada a esta campanha.</p>}

      <h3 className="mt-5 font-semibold">Entradas no estoque</h3>
      {detalhe.entradas.length ? <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
        <thead className="text-xs text-gray-500"><tr><th className="py-1.5">Data</th><th className="py-1.5">Item</th><th className="py-1.5">Quantidade</th><th className="py-1.5">Parceiro ou doador</th><th className="py-1.5 text-right">Valor estimado</th></tr></thead>
        <tbody>{detalhe.entradas.map((e) => <tr key={e.id} className="border-t border-[#f0ede8]">
          <td className="py-2">{dataBR(e.data)}</td><td className="py-2">{e.item}</td><td className="py-2">{qtd(e.quantidade)} {e.unidade}</td>
          <td className="py-2">{e.parceiro ?? e.doador ?? "—"}</td><td className="py-2 text-right">{e.valor_estimado === null ? "—" : moeda(e.valor_estimado)}</td></tr>)}</tbody>
      </table></div> : <p className="mt-2 text-sm text-gray-500">Nenhuma entrada de estoque ligada a esta campanha.</p>}
      <p className="mt-3 text-xs text-gray-500">O valor estimado dos itens é informado na entrada do estoque e é usado só neste painel; ele aparece separado das receitas.</p>
    </>}
    <div className="form-acoes">
      {c && <button className="btn btn-primario" onClick={aoEditar}>Editar</button>}
      <button className="btn btn-secundario" onClick={aoFechar}>Fechar</button>
    </div>
  </Janela>;
}
