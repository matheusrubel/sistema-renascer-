"use client";

import { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { relatorioAtendimentosTotais, type AreaAtendimento, type GrupoContagem, type TotaisAtendimentos } from "../../src/supabase";
import { abrirImpressao, baixarXlsx, MENOS_DE_3, NOTA_MENOS_DE_3, textoContagem } from "../../src/exportacao";
import { dataBR, escapar, hojeISO } from "../atividades/util";

const NOME_AREA: Record<AreaAtendimento, string> = { social: "Social", psicologico: "Psicológico" };
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesTexto = (rotulo: string) => { const [a, m] = rotulo.split("-"); return `${MESES[Number(m) - 1] ?? m}/${a}`; };
const SECOES: [keyof Pick<TotaisAtendimentos, "por_mes" | "por_tipo" | "por_situacao_encaminhamento">, string, string][] = [
  ["por_mes", "Atendimentos por mês", "Mês"], ["por_tipo", "Atendimentos por tipo", "Tipo"], ["por_situacao_encaminhamento", "Encaminhamentos pela situação atual", "Situação"],
];

/** Totais sem nomes da própria área, com a regra de "menos de 3" aplicada pelo banco. */
export function TotaisAtendimentosAba({ token }: { token: string }) {
  const [de, setDe] = useState(`${hojeISO().slice(0, 4)}-01-01`);
  const [ate, setAte] = useState(hojeISO());
  const [dados, setDados] = useState<TotaisAtendimentos | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true); setErro("");
    try { setDados(await relatorioAtendimentosTotais(de, ate, token)); }
    catch (e) { setDados(null); setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [de, ate, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const rotuloLinha = (secao: string, g: GrupoContagem) => (secao === "por_mes" ? mesTexto(g.rotulo) : g.rotulo);
  const periodo = `Período: ${de ? dataBR(de) : "início"} a ${ate ? dataBR(ate) : "hoje"}`;
  const resumo: [string, ReturnType<typeof textoContagem>][] = dados ? [
    ["Atendimentos", textoContagem(dados.total)], ["Pessoas atendidas", textoContagem(dados.pessoas_distintas)], ["Encaminhamentos", textoContagem(dados.encaminhamentos)],
  ] : [];

  async function exportar() {
    if (!dados) return;
    setErro("");
    try {
      await baixarXlsx(`totais-atendimentos-${dados.area}-${de || "inicio"}-a-${ate || "hoje"}`, [
        { nome: "Resumo", colunas: [{ titulo: "Indicador", chave: "rotulo", largura: 30 }, { titulo: "Quantidade", chave: "quantidade", tipo: "numero", largura: 14 }], linhas: resumo.map(([rotulo, quantidade]) => ({ rotulo, quantidade })) },
        ...SECOES.map(([chave, titulo, coluna]) => ({
          nome: titulo,
          colunas: [{ titulo: coluna, chave: "rotulo", largura: 32 }, { titulo: "Quantidade", chave: "quantidade", tipo: "numero" as const, largura: 14 }],
          linhas: dados[chave].map((g) => ({ rotulo: rotuloLinha(chave, g), quantidade: textoContagem(g) })),
        })),
      ], { titulo: `Instituto de Ação Social Renascer · Totais de atendimentos (${NOME_AREA[dados.area]})`, filtros: [periodo], aviso: `Sem nomes. ${NOTA_MENOS_DE_3}` });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    if (!dados) return;
    const tabelas = SECOES.map(([chave, titulo, coluna]) => `<h2>${escapar(titulo)}</h2>${dados[chave].length ? `<table><thead><tr><th>${escapar(coluna)}</th><th class="num">Quantidade</th></tr></thead><tbody>${
      dados[chave].map((g) => `<tr><td>${escapar(rotuloLinha(chave, g))}</td><td class="num">${escapar(textoContagem(g))}</td></tr>`).join("")}</tbody></table>` : "<p>Sem registros no período.</p>"}`).join("");
    const ok = abrirImpressao("Totais de atendimentos", `<h1>Instituto de Ação Social Renascer · Totais de atendimentos (${escapar(NOME_AREA[dados.area])})</h1>
<p class="meta">${escapar(periodo)} · Emitido em ${escapar(dataBR(hojeISO()))}</p>
<table><tbody>${resumo.map(([r, q]) => `<tr><td>${escapar(r)}</td><td class="num">${escapar(q)}</td></tr>`).join("")}</tbody></table>${tabelas}
<p class="meta" style="margin-top:16px">Relatório sem nomes. ${escapar(NOTA_MENOS_DE_3)}</p>`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  return <section aria-label="Totais de atendimentos">
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-44 text-sm">De<input type="date" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-44 text-sm">Até<input type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} /></label>
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!dados} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!dados} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {carregando && <p role="status" className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {dados && <>
      <p className="mt-4 text-sm text-gray-600">Área {NOME_AREA[dados.area].toLowerCase()} · {periodo}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">{resumo.map(([rotulo, valor]) => <article key={rotulo} className="rounded-2xl border border-[#eee9e2] bg-white p-5">
        <p className="text-sm text-gray-500">{rotulo}</p><p className={`mt-2 font-semibold ${valor === MENOS_DE_3 ? "text-lg text-gray-600" : "text-2xl"}`}>{valor}</p></article>)}</div>
      <div className="mt-5 grid gap-4 lg:grid-cols-3">{SECOES.map(([chave, titulo, coluna]) => <article key={chave} className="overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
        <h2 className="px-4 pt-4 text-base font-semibold">{titulo}</h2>
        <table className="mt-2 w-full text-left text-sm"><thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-3">{coluna}</th><th className="p-3 text-right">Quantidade</th></tr></thead>
          <tbody>{dados[chave].map((g) => <tr key={g.rotulo} className="border-t border-[#f0ede8]"><td className="p-3">{rotuloLinha(chave, g)}</td>
            <td className={`p-3 text-right ${g.menos_de_3 ? "text-gray-500" : "font-medium"}`}>{textoContagem(g)}</td></tr>)}
            {!dados[chave].length && <tr><td colSpan={2} className="p-6 text-center text-gray-500">Sem registros no período.</td></tr>}</tbody></table>
      </article>)}</div>
      <p className="mt-5 text-xs leading-5 text-gray-500">Relatório sem nomes, só da sua área. {NOTA_MENOS_DE_3} A situação do encaminhamento é a última registrada.</p>
    </>}
  </section>;
}
