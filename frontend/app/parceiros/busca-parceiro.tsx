"use client";

import { useEffect, useState } from "react";
import { TIPOS_PARCEIRO, buscarParceirosResumo, type ParceiroResumo } from "../../src/supabase";

/**
 * Escolha de um parceiro cadastrado (entrada de estoque e receita do financeiro), no mesmo padrão da busca de pessoa:
 * lista abaixo do campo e "trocar" depois de escolhido.
 */
export function BuscaParceiro({ token, valor, aoMudar, rotulo = "Parceiro cadastrado", prefixo = "Parceiro" }: {
  token: string; valor: ParceiroResumo | null; aoMudar: (p: ParceiroResumo | null) => void; rotulo?: string; prefixo?: string;
}) {
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<ParceiroResumo[]>([]);
  const [buscou, setBuscou] = useState(false);

  useEffect(() => {
    if (valor || busca.trim().length < 2) { setResultados([]); setBuscou(false); return; }
    let vivo = true;
    const espera = setTimeout(() => {
      buscarParceirosResumo(busca, token).then((r) => { if (vivo) { setResultados(r ?? []); setBuscou(true); } }).catch(() => { if (vivo) { setResultados([]); setBuscou(true); } });
    }, 300);
    return () => { vivo = false; clearTimeout(espera); };
  }, [busca, valor, token]);

  if (valor) return <p className="text-sm">{prefixo}: <strong>{valor.nome}</strong> <span className="text-xs text-gray-500">{TIPOS_PARCEIRO[valor.tipo]}{valor.cidade ? ` · ${valor.cidade}` : ""}</span>{" "}
    <button type="button" className="btn btn-link" onClick={() => { aoMudar(null); setBusca(""); }}>trocar</button></p>;

  return <div>
    <label className="block text-sm">{rotulo} <span className="text-gray-400">(opcional)</span>
      <input value={busca} placeholder="Digite ao menos 2 letras do nome ou o CPF/CNPJ" onChange={(e) => setBusca(e.target.value)} /></label>
    {resultados.length > 0 && <ul className="mt-2 max-h-40 divide-y divide-[#f0ede8] overflow-y-auto rounded-xl border border-[#eee9e2]">{resultados.map((r) =>
      <li key={r.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-[#faf9f7]" onClick={() => { aoMudar(r); setBusca(""); }}>
        {r.nome} <span className="text-xs text-gray-500">{TIPOS_PARCEIRO[r.tipo]}{r.cidade ? ` · ${r.cidade}` : ""}</span></button></li>)}</ul>}
    {buscou && !resultados.length && <p className="mt-1 text-xs text-gray-500">Nenhum parceiro ativo encontrado.</p>}
  </div>;
}
