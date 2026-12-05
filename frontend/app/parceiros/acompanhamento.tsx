"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, PhoneCall } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { dataBR } from "../atividades/util";
import {
  ETAPAS_PROSPECCAO, TIPOS_CONTATO, TIPOS_PARCEIRO, acompanhamentoProspeccao, type ItemAcompanhamento, type SituacaoAcompanhamento,
} from "../../src/supabase";
import { RegistrarContato } from "./interacao";
import { SeloEtapa, mensagemDe } from "./comum";

const GRUPOS: { id: SituacaoAcompanhamento; titulo: string; cor: string }[] = [
  { id: "atrasado", titulo: "Atrasados", cor: "border-[#e8b4b4] bg-[#fdf0f0] text-[#9a2f2f]" },
  { id: "hoje", titulo: "Hoje", cor: "border-[#e6d28a] bg-[#fbf4dc] text-[#6d5514]" },
  { id: "semana", titulo: "Próximos 7 dias", cor: "border-[#d9d0ea] bg-[#f6f3fa] text-[#4b3b73]" },
  { id: "futuro", titulo: "Depois", cor: "border-[#eee9e2] bg-white text-[#332652]" },
  { id: "sem_data", titulo: "Sem data", cor: "border-[#eee9e2] bg-[#faf9f7] text-gray-600" },
];

/** Aba "Acompanhamento": prospecções em andamento agrupadas pela data do próximo contato. */
export function Acompanhamento({ gestao, token, aoVer }: { gestao: boolean; token: string; aoVer: (id: string) => void }) {
  const [itens, setItens] = useState<ItemAcompanhamento[] | null>(null);
  const [etapa, setEtapa] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [contato, setContato] = useState<ItemAcompanhamento | null>(null);

  const carregar = useCallback(async () => {
    setErro("");
    try { setItens((await acompanhamentoProspeccao(token)) ?? []); }
    catch (e) { setErro(mensagemDe(e)); setItens([]); }
  }, [token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const visiveis = (itens ?? []).filter((i) => !etapa || i.etapa === etapa);

  return <section>
    <div className="flex flex-wrap items-end gap-3">
      <label className="w-52 text-sm">Etapa<select value={etapa} onChange={(e) => setEtapa(e.target.value)}><option value="">Todas</option>{Object.entries(ETAPAS_PROSPECCAO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <p className="pb-2 text-sm text-gray-500">Parceiros a contatar, em contato ou com proposta enviada, e todos com próximo contato marcado.</p>
    </div>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    {itens === null && <p className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {itens !== null && !visiveis.length && <p className="mt-4 rounded-2xl border border-[#eee9e2] bg-white p-8 text-center text-sm text-gray-500">Nenhuma prospecção em andamento.</p>}

    <div className="mt-4 space-y-5">{GRUPOS.map((g) => {
      const doGrupo = visiveis.filter((i) => i.situacao === g.id);
      if (!doGrupo.length) return null;
      return <article key={g.id} data-grupo={g.id} className={`rounded-2xl border p-4 ${g.cor}`}>
        <h2 className="font-semibold">{g.titulo} <span className="font-normal">({doGrupo.length})</span></h2>
        <ul className="mt-3 space-y-2">{doGrupo.map((i) => <li key={i.id} className="flex flex-wrap items-start justify-between gap-3 rounded-xl bg-white p-3 text-sm text-[#292535]">
          <div className="min-w-0 flex-1">
            <p><span className="font-medium">{i.nome}</span> <span className="text-xs text-gray-500">{TIPOS_PARCEIRO[i.tipo]}</span> <SeloEtapa etapa={i.etapa} /></p>
            <p className="mt-0.5 text-gray-600">{i.proximo_contato ? `Próximo contato: ${dataBR(i.proximo_contato)}` : "Sem data marcada"}
              {i.contato_principal && ` · ${[i.contato_principal.nome, i.contato_principal.telefone].filter(Boolean).join(" · ")}`}
              {i.responsavel && ` · responsável: ${i.responsavel}`}</p>
            {i.ultima_interacao && <p className="mt-0.5 text-xs text-gray-500">Último contato em {dataBR(i.ultima_interacao.data)} ({TIPOS_CONTATO[i.ultima_interacao.tipo_contato] ?? i.ultima_interacao.tipo_contato}): {i.ultima_interacao.resumo}</p>}
          </div>
          <div className="flex items-center gap-0.5">
            <BotaoIcone rotulo="Ver histórico" icone={<Eye size={16} />} aoClicar={() => aoVer(i.id)} />
            {gestao && <BotaoIcone rotulo="Registrar contato" icone={<PhoneCall size={16} />} aoClicar={() => { setAviso(""); setContato(i); }} />}
          </div>
        </li>)}</ul>
      </article>;
    })}</div>

    {contato && <RegistrarContato parceiro={contato} token={token} aoFechar={() => setContato(null)}
      aoSalvar={async (m) => { setContato(null); setAviso(m); await carregar(); }} />}
  </section>;
}
