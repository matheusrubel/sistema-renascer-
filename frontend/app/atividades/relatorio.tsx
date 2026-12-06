"use client";

import { useState } from "react";
import { ArrowLeft, FileSpreadsheet, Printer } from "lucide-react";
import { relatorioTurma, type RelatorioTurma, type Turma } from "../../src/supabase";
import { dataBR, diasTexto, escapar, horarioTexto, hojeISO } from "./util";
import { AVISO_LGPD, baixarXlsx } from "../../src/exportacao";

export function Relatorio({ turma, token, aoVoltar }: { turma: Turma; token: string; aoVoltar: () => void }) {
  const [de, setDe] = useState(turma.data_inicio);
  const [ate, setAte] = useState(hojeISO());
  const [dados, setDados] = useState<RelatorioTurma | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  async function gerar() {
    setCarregando(true); setErro("");
    try { setDados(await relatorioTurma(turma.id, de, ate, token)); }
    catch (e) { setDados(null); setErro((e as Error).message); }
    finally { setCarregando(false); }
  }

  const realizados = dados?.encontros.filter((e) => e.status === "realizado") ?? [];
  const cancelados = (dados?.encontros.length ?? 0) - realizados.length;
  const registros = dados?.participantes.reduce((s, p) => s + p.presencas + p.faltas, 0) ?? 0;
  const presencasTotais = dados?.participantes.reduce((s, p) => s + p.presencas, 0) ?? 0;
  const mediaPresenca = registros ? Math.round((100 * presencasTotais) / registros) : null;

  async function exportar() {
    if (!dados) return;
    setErro("");
    try {
      await baixarXlsx(`relatorio-turma-${dados.turma.nome}-${dados.periodo.de}-a-${dados.periodo.ate}`.replace(/[^\p{L}\p{N}.-]+/gu, "-"), [
        {
          nome: "Frequência",
          colunas: [{ titulo: "Participante", chave: "nome", largura: 36 }, { titulo: "Presenças", chave: "presencas", tipo: "numero" }, { titulo: "Faltas", chave: "faltas", tipo: "numero" }, { titulo: "Presença", chave: "percentual", tipo: "percentual" }],
          linhas: dados.participantes,
        },
        {
          nome: "Encontros",
          colunas: [{ titulo: "Data", chave: "data", tipo: "data", largura: 12 }, { titulo: "Situação", chave: "situacao" }, { titulo: "Presentes", chave: "presentes", tipo: "numero" }, { titulo: "Ausentes", chave: "ausentes", tipo: "numero" },
            { titulo: "Fotos", chave: "fotos", tipo: "numero" }, { titulo: "Motivo do cancelamento", chave: "motivo_cancelamento", largura: 30 }, { titulo: "Planejamento", chave: "planejamento", largura: 40 }, { titulo: "Registro", chave: "relato", largura: 60 }],
          linhas: dados.encontros.map((e) => ({ ...e, situacao: e.status === "cancelado" ? "Cancelado" : "Realizado", presentes: e.status === "cancelado" ? null : e.presentes, ausentes: e.status === "cancelado" ? null : e.ausentes })),
        },
      ], {
        titulo: `Instituto de Ação Social Renascer · Relatório da turma ${dados.turma.nome} (${dados.turma.atividade})`,
        filtros: [`Período: ${dataBR(dados.periodo.de)} a ${dataBR(dados.periodo.ate)}`, `Educadores: ${dados.turma.educadores.join(", ") || "—"}`, `${realizados.length} encontro(s) realizado(s), ${cancelados} cancelado(s)${mediaPresenca === null ? "" : `, presença média ${mediaPresenca}%`}`],
        aviso: AVISO_LGPD,
      });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    if (!dados) return;
    const janela = window.open("", "_blank", "width=900,height=900");
    if (!janela) { setErro("Permita pop-ups neste site para imprimir."); return; }
    const linhasPart = dados.participantes.map((p) => `<tr><td>${escapar(p.nome)}</td><td>${p.presencas}</td><td>${p.faltas}</td><td>${p.percentual === null ? "—" : `${p.percentual}%`}</td></tr>`).join("");
    const linhasEnc = dados.encontros.map((e) => `<section><h3>${escapar(dataBR(e.data))}${e.status === "cancelado" ? " · cancelado" : ""}</h3>
      <p class="meta">${e.status === "cancelado" ? `Motivo: ${escapar(e.motivo_cancelamento || "—")}` : `${e.presentes} presentes · ${e.ausentes} ausentes · ${e.fotos} foto(s)`}</p>
      ${e.planejamento ? `<p><strong>Planejamento:</strong> ${escapar(e.planejamento)}</p>` : ""}${e.relato ? `<p><strong>Registro:</strong><br>${escapar(e.relato).replace(/\n/g, "<br>")}</p>` : ""}</section>`).join("");
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório - ${escapar(dados.turma.nome)}</title><style>
body{font:13px/1.5 Arial,sans-serif;color:#292535;margin:30px 40px}header{border-bottom:2px solid #332652;padding-bottom:10px;margin-bottom:16px}h1{font-size:18px;margin:0;color:#332652}
h2{font-size:14px;margin:20px 0 6px;color:#332652}h3{font-size:13px;margin:0 0 2px}.meta{color:#67766b;font-size:11px;margin:0 0 4px}table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #dce4dc}th{background:#f3eff9;font-size:12px}section{border-bottom:1px solid #eee;padding:8px 0;break-inside:avoid}p{margin:0 0 4px}
footer{margin-top:20px;color:#78847b;font-size:10px}@media print{body{margin:14mm}}</style></head><body>
<header><h1>Instituto de Ação Social Renascer</h1><p class="meta">Relatório da turma · ${escapar(dados.turma.nome)} (${escapar(dados.turma.atividade)})</p>
<p class="meta">${escapar(diasTexto(dados.turma.dias_semana))} ${escapar(horarioTexto(dados.turma.hora_inicio, dados.turma.hora_fim))}${dados.turma.local ? ` · ${escapar(dados.turma.local)}` : ""} · Educadores: ${escapar(dados.turma.educadores.join(", ") || "—")}</p>
<p class="meta">Período: ${escapar(dataBR(dados.periodo.de))} a ${escapar(dataBR(dados.periodo.ate))} · ${realizados.length} encontro(s) realizado(s), ${cancelados} cancelado(s)${mediaPresenca === null ? "" : ` · presença média ${mediaPresenca}%`}</p></header>
<h2>Frequência por participante</h2><table><thead><tr><th>Participante</th><th>Presenças</th><th>Faltas</th><th>Presença</th></tr></thead><tbody>${linhasPart}</tbody></table>
<h2>Encontros</h2>${linhasEnc || "<p>Nenhum encontro registrado no período.</p>"}
<footer>Documento com dados pessoais. Use apenas para a finalidade institucional informada.</footer><script>window.onload=()=>window.print()<\/script></body></html>`);
    janela.document.close();
  }

  return <section>
    <button className="btn btn-link mb-4" onClick={aoVoltar}><ArrowLeft size={16} />Voltar às turmas</button>
    <h1 className="text-2xl font-semibold">Relatório · {turma.nome}</h1>
    <p className="mt-1 text-sm text-gray-500">{turma.atividade} · {diasTexto(turma.dias_semana)} {horarioTexto(turma.hora_inicio, turma.hora_fim)}</p>

    <div className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-48 text-sm">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-48 text-sm">Até<input type="date" value={ate} min={de} max={hojeISO()} onChange={(e) => setAte(e.target.value)} /></label>
      <button className="btn btn-primario" disabled={carregando || !de || !ate} onClick={() => void gerar()}>{carregando ? "Gerando…" : "Gerar relatório"}</button>
      {dados && <button className="btn btn-secundario" onClick={() => void exportar()}><FileSpreadsheet size={16} />Exportar Excel</button>}
      {dados && <button className="btn btn-secundario" onClick={imprimir}><Printer size={16} />Imprimir</button>}
    </div>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

    {dados && <div className="mt-6 space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        {[["Encontros realizados", realizados.length], ["Encontros cancelados", cancelados], ["Presença média", mediaPresenca === null ? "—" : `${mediaPresenca}%`]].map(([rotulo, valor]) =>
          <article key={String(rotulo)} className="rounded-2xl border border-[#eee9e2] bg-white p-5"><p className="text-sm text-gray-500">{rotulo}</p><p className="mt-2 text-2xl font-semibold">{valor}</p></article>)}
      </div>

      <article className="overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
        <table className="w-full min-w-[520px] text-left text-sm"><thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Participante</th><th className="p-4">Presenças</th><th className="p-4">Faltas</th><th className="p-4">Presença</th></tr></thead>
          <tbody>{dados.participantes.map((p, i) => <tr key={`${i}-${p.nome}`}className="border-t border-[#f0ede8]"><td className="p-4 font-medium">{p.nome}</td><td className="p-4">{p.presencas}</td><td className="p-4">{p.faltas}</td>
            <td className="p-4">{p.percentual === null ? "—" : <span className="inline-flex items-center gap-2"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-[#f0ede8]"><span className="block h-full rounded-full bg-[#2b6038]" style={{ width: `${p.percentual}%` }} /></span>{p.percentual}%</span>}</td></tr>)}
            {!dados.participantes.length && <tr><td colSpan={4} className="p-8 text-center text-gray-500">Sem participantes no período.</td></tr>}</tbody></table>
      </article>

      <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
        <h2 className="text-lg font-semibold">Encontros do período</h2>
        {!dados.encontros.length ? <p className="mt-3 text-sm text-gray-500">Nenhum encontro registrado neste período.</p> :
          <ul className="mt-3 divide-y divide-[#f0ede8]">{dados.encontros.map((e) => <li key={e.data} className="py-3 text-sm">
            <p className="font-medium">{dataBR(e.data)} {e.status === "cancelado" && <span className="ml-2 rounded-full bg-[#fbf4dc] px-2 py-0.5 text-xs font-normal text-[#6d5514]">Cancelado</span>}</p>
            <p className="text-xs text-gray-500">{e.status === "cancelado" ? `Motivo: ${e.motivo_cancelamento || "—"}` : `${e.presentes} presentes · ${e.ausentes} ausentes · ${e.fotos} foto(s)`}</p>
            {e.planejamento && <p className="mt-1"><strong>Planejamento:</strong> {e.planejamento}</p>}
            {e.relato && <p className="mt-1 whitespace-pre-wrap"><strong>Registro:</strong> {e.relato}</p>}
          </li>)}</ul>}
      </article>
    </div>}
  </section>;
}
