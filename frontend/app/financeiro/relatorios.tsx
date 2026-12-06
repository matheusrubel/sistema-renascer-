"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { dataBR, escapar, hojeISO } from "../atividades/util";
import { TIPOS_LANCAMENTO, relatorioFinanceiro, type RelatorioFin } from "../../src/supabase";
import { abrirImpressao, baixarXlsx, type AbaPlanilha } from "../../src/exportacao";
import { moeda } from "../estoque/comum";
import { inicioDoMes, mesTexto, type DadosFin } from "./comum";

export type FiltroRelatorio = { projetoId: string; de: string; ate: string };
type Secao = "por_projeto" | "por_centro" | "por_categoria" | "por_mes" | "linhas";
const SECOES: [Secao, string][] = [["por_projeto", "Resumo por projeto"], ["por_centro", "Por centro de custo"], ["por_categoria", "Por categoria"], ["por_mes", "Por mês"], ["linhas", "Lançamentos detalhados"]];

/** Colunas de cada seção, usadas na tela, no Excel e na impressão. */
function tabela(secao: Secao, r: RelatorioFin): AbaPlanilha {
  const nome = SECOES.find(([s]) => s === secao)![1];
  switch (secao) {
    case "por_projeto": return { nome, colunas: [{ titulo: "Projeto", chave: "projeto" }, { titulo: "Receitas", chave: "receitas", tipo: "moeda" }, { titulo: "Despesas", chave: "despesas", tipo: "moeda" }, { titulo: "Saldo do período", chave: "saldo_periodo", tipo: "moeda" }], linhas: r.por_projeto };
    case "por_centro": return { nome, colunas: [{ titulo: "Centro de custo", chave: "centro" }, { titulo: "Despesas", chave: "despesas", tipo: "moeda" }, { titulo: "Receitas", chave: "receitas", tipo: "moeda" }], linhas: r.por_centro };
    case "por_categoria": return { nome, colunas: [{ titulo: "Tipo", chave: "tipo_texto" }, { titulo: "Categoria", chave: "categoria" }, { titulo: "Total", chave: "total", tipo: "moeda" }], linhas: r.por_categoria.map((c) => ({ ...c, tipo_texto: TIPOS_LANCAMENTO[c.tipo] })) };
    case "por_mes": return { nome, colunas: [{ titulo: "Mês", chave: "mes_texto" }, { titulo: "Receitas", chave: "receitas", tipo: "moeda" }, { titulo: "Despesas", chave: "despesas", tipo: "moeda" }, { titulo: "Resultado", chave: "resultado", tipo: "moeda" }], linhas: r.por_mes.map((m) => ({ ...m, mes_texto: mesTexto(m.mes), resultado: Number(m.receitas) - Number(m.despesas) })) };
    case "linhas": return { nome, colunas: [
      { titulo: "Data", chave: "data", tipo: "data" }, { titulo: "Nº", chave: "numero", tipo: "numero" }, { titulo: "Tipo", chave: "tipo_texto" }, { titulo: "Descrição", chave: "descricao", largura: 40 },
      { titulo: "Categoria", chave: "categoria" }, { titulo: "Projeto", chave: "projeto" }, { titulo: "Centro de custo", chave: "centro" }, { titulo: "Valor da parcela", chave: "valor_parcela", tipo: "moeda" },
      { titulo: "Documento", chave: "documento" }, { titulo: "Comprovantes", chave: "comprovantes", tipo: "numero" },
    ], linhas: r.linhas.map((l) => ({ ...l, tipo_texto: TIPOS_LANCAMENTO[l.tipo] })) };
  }
}

const celulaTexto = (valor: unknown, tipo?: string) => tipo === "moeda" ? moeda(Number(valor ?? 0)) : tipo === "data" ? dataBR(String(valor ?? "")) : String(valor ?? "—");

export function Relatorios({ dados, filtroInicial, token }: { dados: DadosFin; filtroInicial: FiltroRelatorio | null; token: string }) {
  const [de, setDe] = useState(filtroInicial?.de ?? inicioDoMes());
  const [ate, setAte] = useState(filtroInicial?.ate ?? hojeISO());
  const [projetoId, setProjetoId] = useState(filtroInicial?.projetoId ?? "");
  const [centroId, setCentroId] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [ocultas, setOcultas] = useState<Set<Secao>>(new Set());
  const [relatorio, setRelatorio] = useState<RelatorioFin | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setCarregando(true); setErro("");
    try { const r = await relatorioFinanceiro({ de, ate, projetoId, centroCustoId: centroId, categoriaId }, token); if (n === requisicao.current) setRelatorio(r); }
    catch (e) { if (n === requisicao.current) setErro((e as Error).message); }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [de, ate, projetoId, centroId, categoriaId, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const selecionadas = SECOES.filter(([s]) => !ocultas.has(s));
  const filtros = [
    `Período: ${dataBR(de) || "início"} a ${dataBR(ate) || "hoje"}`,
    projetoId && `Projeto: ${dados.projetos.find((p) => p.id === projetoId)?.nome ?? ""}`,
    centroId && `Centro de custo: ${dados.centros.find((c) => c.id === centroId)?.nome ?? ""}`,
    categoriaId && `Categoria: ${dados.categorias.find((c) => c.id === categoriaId)?.nome ?? ""}`,
  ].filter(Boolean) as string[];
  const alternar = (s: Secao) => setOcultas((atual) => { const novo = new Set(atual); if (novo.has(s)) novo.delete(s); else novo.add(s); return novo; });

  async function exportar() {
    if (!relatorio) return;
    setErro("");
    try { await baixarXlsx(`prestacao-de-contas-${de || "inicio"}-a-${ate || "hoje"}`, selecionadas.map(([s]) => tabela(s, relatorio)), { titulo: "Instituto de Ação Social Renascer · Prestação de contas", filtros }); }
    catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    if (!relatorio) return;
    const corpo = selecionadas.map(([s]) => {
      const t = tabela(s, relatorio);
      const cab = t.colunas.map((c) => `<th${c.tipo === "moeda" ? ' class="num"' : ""}>${escapar(c.titulo)}</th>`).join("");
      const linhas = t.linhas.map((l) => `<tr>${t.colunas.map((c) => `<td${c.tipo === "moeda" ? ' class="num"' : ""}>${escapar(celulaTexto(l[c.chave], c.tipo))}</td>`).join("")}</tr>`).join("");
      return `<h2>${escapar(t.nome)}</h2>${t.linhas.length ? `<table><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody></table>` : "<p>Sem dados.</p>"}`;
    }).join("");
    const ok = abrirImpressao("Prestação de contas", `<h1>Instituto de Ação Social Renascer · Prestação de contas</h1><p class="meta">${filtros.map(escapar).join(" · ")}</p>${corpo}`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  return <section>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-40 text-sm">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-40 text-sm">Até<input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></label>
      <label className="w-52 text-sm">Projeto<select value={projetoId} onChange={(e) => setProjetoId(e.target.value)}><option value="">Todos</option>{dados.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
      <label className="w-48 text-sm">Centro de custo<select value={centroId} onChange={(e) => setCentroId(e.target.value)}><option value="">Todos</option>{dados.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label className="w-52 text-sm">Categoria<select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}><option value="">Todas</option>{dados.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome} ({TIPOS_LANCAMENTO[c.tipo].toLowerCase()})</option>)}</select></label>
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!relatorio || !selecionadas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!relatorio || !selecionadas.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>
    <fieldset className="mt-4 rounded-2xl border border-[#eee9e2] bg-white p-4"><legend className="px-1 text-sm font-medium">Seções do relatório</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">{SECOES.map(([s, rotulo]) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!ocultas.has(s)} onChange={() => alternar(s)} />{rotulo}</label>)}</div>
    </fieldset>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {carregando && !relatorio && <p className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {relatorio && <div className="mt-4 space-y-5">{selecionadas.map(([s]) => {
      const t = tabela(s, relatorio);
      return <article key={s} className="rounded-2xl border border-[#eee9e2] bg-white p-5">
        <h2 className="text-lg font-semibold">{t.nome}</h2>
        {t.linhas.length ? <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="text-xs text-gray-500"><tr>{t.colunas.map((c) => <th key={c.chave} className={`py-2 pr-3 ${c.tipo === "moeda" ? "text-right" : ""}`}>{c.titulo}</th>)}</tr></thead>
          <tbody>{t.linhas.map((l, i) => <tr key={i} className="border-t border-[#f0ede8]">{t.colunas.map((c) => <td key={c.chave} className={`py-2 pr-3 ${c.tipo === "moeda" ? "text-right" : ""}`}>{celulaTexto(l[c.chave], c.tipo)}</td>)}</tr>)}</tbody>
        </table></div> : <p className="mt-3 text-sm text-gray-500">Sem dados.</p>}
      </article>;
    })}</div>}
    <p className="mt-6 text-xs leading-5 text-gray-500">Os valores são calculados sobre as parcelas do rateio: uma despesa dividida entre projetos aparece em cada projeto com a sua parte. Estornos entram com valor negativo e anulam o lançamento original.</p>
  </section>;
}
