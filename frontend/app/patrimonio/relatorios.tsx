"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Printer, Tags } from "lucide-react";
import { escapar } from "../atividades/util";
import { numeroBem, relatorioPatrimonio, type FiltrosBens, type RelatorioPatrimonio } from "../../src/supabase";
import { abrirImpressao, baixarXlsx, type AbaPlanilha } from "../../src/exportacao";
import { moeda } from "../estoque/comum";
import { COLUNAS_BENS, FiltrosBensPainel, linhaExcelBem, textoFiltrosBens } from "./bens";
import type { DadosPat } from "./comum";

type Secao = "por_categoria" | "por_origem" | "por_projeto" | "por_localizacao" | "por_situacao" | "bens";
const SECOES: [Secao, string, string][] = [
  ["por_categoria", "Por categoria", "Categoria"], ["por_origem", "Por origem", "Origem"], ["por_projeto", "Por projeto", "Projeto"],
  ["por_localizacao", "Por localização", "Localização"], ["por_situacao", "Por situação", "Situação"], ["bens", "Lista de bens", ""],
];

function tabela(secao: Secao, r: RelatorioPatrimonio): AbaPlanilha {
  const [, nome, rotulo] = SECOES.find(([s]) => s === secao)!;
  if (secao === "bens") return { nome, colunas: COLUNAS_BENS, linhas: r.bens.map(linhaExcelBem) };
  const linhas = r[secao];
  const total = { rotulo: "Total", quantidade: linhas.reduce((s, l) => s + Number(l.quantidade), 0), valor_total: linhas.reduce((s, l) => s + Number(l.valor_total), 0) };
  return {
    nome,
    colunas: [{ titulo: rotulo, chave: "rotulo", largura: 32 }, { titulo: "Quantidade", chave: "quantidade", tipo: "numero" }, { titulo: "Valor de referência", chave: "valor_total", tipo: "moeda", largura: 18 }],
    linhas: linhas.length ? [...linhas, total] : [],
  };
}

const celula = (valor: unknown, tipo?: string) => tipo === "moeda" ? moeda(Number(valor ?? 0)) : String(valor ?? "—");
/** Na tela e na impressão, a lista de bens mostra só as colunas principais. */
const COLUNAS_TELA = ["numero_texto", "descricao", "categoria", "localizacao", "situacao_texto", "origem_texto", "valor_referencia"];

export function RelatoriosPatrimonio({ dados, token }: { dados: DadosPat; token: string }) {
  const [filtros, setFiltros] = useState<FiltrosBens>({ situacao: "" });
  const [ocultas, setOcultas] = useState<Set<Secao>>(new Set());
  const [relatorio, setRelatorio] = useState<RelatorioPatrimonio | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  const chave = JSON.stringify(filtros);
  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setCarregando(true); setErro("");
    try { const r = await relatorioPatrimonio(JSON.parse(chave), token); if (n === requisicao.current) setRelatorio(r); }
    catch (e) { if (n === requisicao.current) setErro((e as Error).message); }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [chave, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const selecionadas = SECOES.filter(([s]) => !ocultas.has(s));
  const filtrosTexto = textoFiltrosBens(filtros, dados);
  const alternar = (s: Secao) => setOcultas((atual) => { const novo = new Set(atual); if (novo.has(s)) novo.delete(s); else novo.add(s); return novo; });

  async function exportar() {
    if (!relatorio) return;
    setErro("");
    try { await baixarXlsx("relatorio-patrimonial", selecionadas.map(([s]) => tabela(s, relatorio)), { titulo: "Instituto de Ação Social Renascer · Relatório patrimonial", filtros: filtrosTexto }); }
    catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    if (!relatorio) return;
    const corpo = selecionadas.map(([s]) => {
      const t = tabela(s, relatorio);
      const colunas = s === "bens" ? t.colunas.filter((c) => COLUNAS_TELA.includes(c.chave)) : t.colunas;
      const cab = colunas.map((c) => `<th${c.tipo === "moeda" || c.tipo === "numero" ? ' class="num"' : ""}>${escapar(c.titulo)}</th>`).join("");
      const linhas = t.linhas.map((l) => `<tr>${colunas.map((c) => `<td${c.tipo === "moeda" || c.tipo === "numero" ? ' class="num"' : ""}>${escapar(celula(l[c.chave], c.tipo))}</td>`).join("")}</tr>`).join("");
      return `<h2>${escapar(t.nome)}</h2>${t.linhas.length ? `<table><thead><tr>${cab}</tr></thead><tbody>${linhas}</tbody></table>` : "<p>Sem dados.</p>"}`;
    }).join("");
    const ok = abrirImpressao("Relatório patrimonial", `<h1>Instituto de Ação Social Renascer · Relatório patrimonial</h1><p class="meta">${filtrosTexto.map(escapar).join(" · ")}</p>${corpo}`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  /** Etiquetas simples (número e descrição) para colar nos bens. */
  function imprimirEtiquetas() {
    if (!relatorio?.bens.length) return;
    const etiquetas = relatorio.bens.map((b) => `<div class="etq"><strong>${escapar(numeroBem(b.numero))}</strong><span>${escapar(b.descricao)}</span><small>Instituto Renascer · ${escapar(b.localizacao)}</small></div>`).join("");
    const ok = abrirImpressao("Etiquetas de patrimônio", `<style>.grade{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.etq{border:1px dashed #999;padding:8px;display:flex;flex-direction:column;gap:2px;break-inside:avoid}.etq strong{font:bold 18px monospace;color:#332652}.etq small{color:#67766b}</style><div class="grade">${etiquetas}</div>`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  return <section>
    <FiltrosBensPainel f={filtros} aoMudar={setFiltros} dados={dados} comBusca={false} />
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <div className="ml-auto flex flex-wrap gap-2">
        <button className="btn btn-secundario" disabled={!relatorio?.bens.length} onClick={imprimirEtiquetas}><Tags size={15} />Imprimir etiquetas</button>
        <button className="btn btn-secundario" disabled={!relatorio || !selecionadas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!relatorio || !selecionadas.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>
    <fieldset className="mt-4 rounded-2xl border border-[#eee9e2] bg-white p-4"><legend className="px-1 text-sm font-medium">Seções do relatório</legend>
      <div className="flex flex-wrap gap-x-5 gap-y-2">{SECOES.map(([s, rotulo]) => <label key={s} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!ocultas.has(s)} onChange={() => alternar(s)} />{rotulo}</label>)}</div>
    </fieldset>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {carregando && !relatorio && <p className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {relatorio && <div className="mt-4 grid gap-5 lg:grid-cols-2">{selecionadas.map(([s]) => {
      const t = tabela(s, relatorio);
      const colunas = s === "bens" ? t.colunas.filter((c) => COLUNAS_TELA.includes(c.chave)) : t.colunas;
      const direita = (tipo?: string) => (tipo === "moeda" || tipo === "numero" ? "text-right" : "");
      return <article key={s} className={`rounded-2xl border border-[#eee9e2] bg-white p-5 ${s === "bens" ? "lg:col-span-2" : ""}`}>
        <h2 className="text-lg font-semibold">{t.nome}</h2>
        {t.linhas.length ? <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
          <thead className="text-xs text-gray-500"><tr>{colunas.map((c) => <th key={c.chave} className={`py-2 pr-3 ${direita(c.tipo)}`}>{c.titulo}</th>)}</tr></thead>
          <tbody>{t.linhas.map((l, i) => <tr key={i} className={`border-t border-[#f0ede8] ${s !== "bens" && i === t.linhas.length - 1 ? "font-semibold" : ""}`}>{colunas.map((c) => <td key={c.chave} className={`py-2 pr-3 ${direita(c.tipo)}`}>{celula(l[c.chave], c.tipo)}</td>)}</tr>)}</tbody>
        </table></div> : <p className="mt-3 text-sm text-gray-500">Sem dados.</p>}
      </article>;
    })}</div>}
    <p className="mt-6 text-xs leading-5 text-gray-500">O valor de referência é o informado no cadastro de cada bem (bens sem valor contam como R$ 0,00). Por padrão os bens baixados ficam fora; escolha “Todas, inclusive baixados” na situação para incluí-los.</p>
  </section>;
}
