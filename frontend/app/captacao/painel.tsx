"use client";

import { Eye, History, Pencil } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { dataBR } from "../atividades/util";
import { SITUACOES_CAMPANHA, type CampanhaPainel, type SituacaoCampanha } from "../../src/supabase";
import { moeda } from "../estoque/comum";

export const ROXO = "#332652";
export const ROXO_CLARO = "#9d8fc2";
export const percentualCampanha = (p: number | null | undefined) =>
  `${Number(p ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;

export function prazoTexto(c: Pick<CampanhaPainel, "dias_restantes" | "situacao" | "inicio">, hoje: string) {
  if (c.situacao === "cancelada") return "cancelada";
  if (c.dias_restantes === null) return "prazo encerrado";
  if (c.inicio > hoje) return `começa em ${dataBR(c.inicio)}`;
  if (c.dias_restantes === 0) return "termina hoje";
  return c.dias_restantes === 1 ? "falta 1 dia" : `faltam ${c.dias_restantes} dias`;
}

const COR_SITUACAO: Record<SituacaoCampanha, string> = {
  planejada: "bg-[#f3eef9] text-[#4b3b73]", ativa: "bg-[#e5f4e4] text-[#2b6038]", encerrada: "bg-[#f0ede8] text-gray-700", cancelada: "bg-[#fbebeb] text-[#9a2f2f]",
};
export const SeloSituacao = ({ situacao }: { situacao: SituacaoCampanha }) =>
  <span className={`rounded-full px-2 py-0.5 text-xs ${COR_SITUACAO[situacao]}`}>{SITUACOES_CAMPANHA[situacao]}</span>;

/** Card da campanha: arrecadado x meta, barra de progresso em CSS, prazo, responsável e doadores. */
export function CardCampanha({ c, hoje, aoVer, aoEditar, aoHistorico }: {
  c: CampanhaPainel; hoje: string; aoVer: () => void; aoEditar: () => void; aoHistorico: () => void;
}) {
  const pct = Number(c.percentual);
  const larguraReceitas = Math.max(0, Math.min(100, (Number(c.receitas) / Number(c.meta)) * 100));
  const larguraItens = Math.max(0, Math.min(100 - larguraReceitas, (Number(c.itens_estimado) / Number(c.meta)) * 100));
  return <article className="flex flex-col rounded-2xl border border-[#eee9e2] bg-white p-5" aria-label={`Campanha ${c.nome}`}>
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0"><h3 className="truncate font-semibold" title={c.nome}>{c.nome}</h3>
        <p className="mt-0.5 text-xs text-gray-500">{dataBR(c.inicio)} a {dataBR(c.fim)} · {prazoTexto(c, hoje)}</p></div>
      <SeloSituacao situacao={c.situacao} />
    </div>
    <p className="mt-3 text-sm"><strong>{moeda(c.arrecadado)}</strong> de {moeda(c.meta)} <span className="font-semibold text-[#332652]">({percentualCampanha(pct)})</span></p>
    <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-[#ece9e4]" role="progressbar" aria-label={`Arrecadado de ${c.nome}`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(pct))} aria-valuetext={`${percentualCampanha(pct)} da meta`}>
      <div className="h-full" style={{ width: `${larguraReceitas}%`, background: ROXO }} />
      {larguraItens > 0 && <div className="h-full border-l-2 border-white" style={{ width: `${larguraItens}%`, background: ROXO_CLARO }} />}
    </div>
    <p className="mt-2 text-xs text-gray-600">Receitas {moeda(c.receitas)} · Itens (valor estimado) {moeda(c.itens_estimado)} · {c.qtd_doacoes} doação(ões)</p>
    {c.responsavel && <p className="mt-1 text-xs text-gray-600">Responsável: {c.responsavel}</p>}
    {pct >= 100 && <p className="mt-2 text-xs font-medium text-[#2b6038]">Meta alcançada</p>}

    <div className="mt-3 border-t border-[#f0ede8] pt-3">
      <p className="text-xs font-medium text-gray-500">Doadores da campanha</p>
      {c.doadores.length || c.sem_parceiro.qtd ? <ul className="mt-1 space-y-0.5 text-xs">
        {c.doadores.slice(0, 5).map((d) => <li key={d.parceiro_id} className="flex justify-between gap-2"><span className="truncate">{d.parceiro}</span>
          <span className="shrink-0 text-gray-600">{moeda(Number(d.receitas) + Number(d.itens_estimado))}</span></li>)}
        {c.doadores.length > 5 && <li className="text-gray-500">e mais {c.doadores.length - 5} doador(es) — veja o detalhe</li>}
        {c.sem_parceiro.qtd > 0 && <li className="flex justify-between gap-2 text-gray-500"><span>Sem parceiro cadastrado ({c.sem_parceiro.qtd})</span><span>{moeda(c.sem_parceiro.valor)}</span></li>}
      </ul> : <p className="mt-1 text-xs text-gray-400">Nenhuma doação registrada.</p>}
    </div>
    <div className="mt-auto flex justify-end gap-0.5 pt-3">
      <BotaoIcone rotulo="Ver detalhe" icone={<Eye size={16} />} aoClicar={aoVer} />
      <BotaoIcone rotulo="Editar campanha" icone={<Pencil size={16} />} aoClicar={aoEditar} />
      <BotaoIcone rotulo="Histórico de alterações" icone={<History size={16} />} aoClicar={aoHistorico} />
    </div>
  </article>;
}

/**
 * Gráfico de barras horizontais em SVG próprio: a barra cinza é a meta e, sobre ela, o arrecadado em roxo,
 * dividido em receitas (cheia) e itens com valor estimado (hachurado). Tabela equivalente para leitores de tela.
 */
export function GraficoMetaArrecadado({ campanhas }: { campanhas: CampanhaPainel[] }) {
  if (!campanhas.length) return null;
  const LARGURA = 760, ROTULO = 180, DIREITA = 250, LINHA = 46, BARRA = 16, TOPO = 8;
  const util = LARGURA - ROTULO - DIREITA;
  const maximo = Math.max(...campanhas.map((c) => Math.max(Number(c.meta), Number(c.arrecadado))), 1);
  const escala = (v: number) => (Math.max(0, v) / maximo) * util;
  const altura = TOPO + campanhas.length * LINHA;
  const corta = (t: string) => (t.length > 26 ? `${t.slice(0, 25)}…` : t);
  const descricao = `Meta e arrecadado por campanha: ${campanhas.map((c) => `${c.nome}, ${moeda(c.arrecadado)} de ${moeda(c.meta)} (${percentualCampanha(c.percentual)})`).join("; ")}.`;

  return <figure className="rounded-2xl border border-[#eee9e2] bg-white p-5">
    <figcaption className="flex flex-wrap items-center justify-between gap-3">
      <span className="font-semibold">Meta x arrecadado</span>
      <span className="flex flex-wrap gap-4 text-xs text-gray-600" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm bg-[#e4e0da]" />Meta</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: ROXO }} />Receitas</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: `repeating-linear-gradient(45deg, ${ROXO_CLARO} 0 3px, #c9bfe0 3px 6px)` }} />Itens (valor estimado)</span>
      </span>
    </figcaption>
    <div className="mt-3 overflow-x-auto">
      <svg role="img" aria-label={descricao} viewBox={`0 0 ${LARGURA} ${altura}`} className="h-auto w-full min-w-[620px]" style={{ maxHeight: 60 + campanhas.length * 52 }}>
        <defs>
          <pattern id="hachura-itens" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#c9bfe0" /><rect width="3" height="6" fill={ROXO_CLARO} />
          </pattern>
        </defs>
        {campanhas.map((c, i) => {
          const y = TOPO + i * LINHA;
          const wMeta = escala(Number(c.meta));
          const wRec = escala(Number(c.receitas));
          const wItens = escala(Number(c.itens_estimado));
          const dica = `${c.nome}\nMeta: ${moeda(c.meta)}\nReceitas: ${moeda(c.receitas)}\nItens (valor estimado): ${moeda(c.itens_estimado)}\nArrecadado: ${moeda(c.arrecadado)} (${percentualCampanha(c.percentual)})`;
          return <g key={c.id}>
            <title>{dica}</title>
            <rect x={0} y={y} width={LARGURA} height={LINHA} fill="transparent" />
            <text x={0} y={y + BARRA / 2 + 5} fontSize={13} fill="#1f1a2b">{corta(c.nome)}</text>
            <text x={0} y={y + BARRA / 2 + 21} fontSize={11} fill="#6b6575">{SITUACOES_CAMPANHA[c.situacao]}</text>
            <rect x={ROTULO} y={y} width={wMeta} height={BARRA} rx={4} fill="#e4e0da" />
            {wRec > 0 && <rect x={ROTULO} y={y} width={wRec} height={BARRA} rx={4} fill={ROXO} />}
            {wItens > 0 && <rect x={ROTULO + wRec + (wRec > 0 ? 2 : 0)} y={y} width={Math.max(0, wItens - (wRec > 0 ? 2 : 0))} height={BARRA} rx={4} fill="url(#hachura-itens)" />}
            <line x1={ROTULO + wMeta} x2={ROTULO + wMeta} y1={y - 3} y2={y + BARRA + 3} stroke="#8a8494" strokeWidth={2} />
            <text x={ROTULO + Math.max(wMeta, wRec + wItens) + 8} y={y + BARRA / 2 + 5} fontSize={12} fill="#1f1a2b">
              {moeda(c.arrecadado)} de {moeda(c.meta)} ({percentualCampanha(c.percentual)})
            </text>
          </g>;
        })}
      </svg>
    </div>
    <table className="sr-only">
      <caption>Meta e arrecadado por campanha</caption>
      <thead><tr><th>Campanha</th><th>Situação</th><th>Meta</th><th>Receitas</th><th>Itens (valor estimado)</th><th>Arrecadado</th><th>Percentual</th></tr></thead>
      <tbody>{campanhas.map((c) => <tr key={c.id}><td>{c.nome}</td><td>{SITUACOES_CAMPANHA[c.situacao]}</td><td>{moeda(c.meta)}</td><td>{moeda(c.receitas)}</td>
        <td>{moeda(c.itens_estimado)}</td><td>{moeda(c.arrecadado)}</td><td>{percentualCampanha(c.percentual)}</td></tr>)}</tbody>
    </table>
  </figure>;
}
