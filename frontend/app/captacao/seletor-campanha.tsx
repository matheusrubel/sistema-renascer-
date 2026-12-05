"use client";

import { useEffect, useState } from "react";
import { campanhaRecebe, campanhasResumo, type CampanhaResumo } from "../../src/supabase";
import { dataBR } from "../atividades/util";

/**
 * Seletor "Campanha (opcional)" da entrada de estoque e da receita do financeiro.
 * Ativas primeiro; encerradas aceitam registro atrasado; planejadas aparecem desabilitadas (ainda não recebem doações).
 */
export function SeletorCampanha({ token, valor, aoMudar, className = "text-sm" }: {
  token: string; valor: string; aoMudar: (id: string, campanha: CampanhaResumo | null) => void; className?: string;
}) {
  const [campanhas, setCampanhas] = useState<CampanhaResumo[]>([]);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    campanhasResumo(token).then((c) => { if (ativo) setCampanhas(c ?? []); }).catch((e) => { if (ativo) setErro((e as Error).message); });
    return () => { ativo = false; };
  }, [token]);

  const rotulo = (c: CampanhaResumo) =>
    c.situacao === "ativa" ? `${c.nome} (até ${dataBR(c.fim)})` : c.situacao === "encerrada" ? `${c.nome} (encerrada)` : `${c.nome} (planejada, ainda não recebe)`;

  return <label className={className}>Campanha <span className="text-gray-400">(opcional)</span>
    <select value={valor} onChange={(e) => aoMudar(e.target.value, campanhas.find((c) => c.id === e.target.value) ?? null)}>
      <option value="">Nenhuma</option>
      {campanhas.map((c) => <option key={c.id} value={c.id} disabled={!campanhaRecebe(c.situacao)}>{rotulo(c)}</option>)}
    </select>
    {erro && <span role="alert" className="mt-1 block text-xs text-red-700">Não foi possível carregar as campanhas: {erro}</span>}
  </label>;
}
