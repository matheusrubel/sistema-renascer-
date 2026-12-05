"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { dataBR, escapar, hojeISO } from "../atividades/util";
import { ORIGENS_ESTOQUE, movimentacoesEstoque, type DestinoEstoque, type ItemEstoque, type MovimentoEstoque } from "../../src/supabase";
import { moeda, qtd } from "./comum";
import { baixarXlsx } from "../../src/exportacao";

const TIPO: Record<MovimentoEstoque["tipo"], string> = { entrada: "Entrada", saida: "Saída", ajuste: "Ajuste" };
const inicioDoMes = () => `${hojeISO().slice(0, 8)}01`;

export function Movimentacoes({ itens, destinos, token }: { itens: ItemEstoque[]; destinos: DestinoEstoque[]; token: string }) {
  const [de, setDe] = useState(inicioDoMes());
  const [ate, setAte] = useState(hojeISO());
  const [itemId, setItemId] = useState("");
  const [tipo, setTipo] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [linhas, setLinhas] = useState<MovimentoEstoque[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setCarregando(true); setErro("");
    try { const r = await movimentacoesEstoque({ de, ate, itemId, tipo, destinoId }, token); if (n === requisicao.current) setLinhas(r); }
    catch (e) { if (n === requisicao.current) setErro((e as Error).message); }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [de, ate, itemId, tipo, destinoId, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  // Totais por item e destino no período (quantidade sempre positiva).
  const resumo = useMemo(() => {
    const porDestino = new Map<string, { quantidade: Map<string, number>; valor: number }>();
    let entradas = 0, saidas = 0, ajustes = 0;
    for (const l of linhas) {
      if (l.tipo === "entrada") entradas++; else if (l.tipo === "saida") saidas++; else ajustes++;
      if (l.tipo !== "saida") continue;
      const chave = l.destino || "—";
      const atual = porDestino.get(chave) ?? { quantidade: new Map(), valor: 0 };
      const unidade = `${l.item} (${l.unidade})`;
      atual.quantidade.set(unidade, (atual.quantidade.get(unidade) ?? 0) + Math.abs(Number(l.quantidade)));
      atual.valor += Number(l.valor ?? 0);
      porDestino.set(chave, atual);
    }
    return { entradas, saidas, ajustes, porDestino: [...porDestino.entries()] };
  }, [linhas]);

  const detalhe = (l: MovimentoEstoque) => l.tipo === "entrada"
    ? [ORIGENS_ESTOQUE[l.origem_tipo ?? ""] ?? l.origem_tipo, l.parceiro ?? l.doador, l.campanha ? `Campanha: ${l.campanha}${l.valor_estimado != null ? ` (est. ${moeda(l.valor_estimado)})` : ""}` : ""].filter(Boolean).join(" · ")
    : l.tipo === "saida" ? [l.destino, l.pessoa, l.valor !== null ? moeda(l.valor) : "", l.motivo].filter(Boolean).join(" · ") : l.motivo || "";

  async function exportar() {
    setErro("");
    const destinoNome = destinos.find((d) => d.id === destinoId)?.nome;
    const itemNome = itens.find((i) => i.id === itemId)?.nome;
    try {
      await baixarXlsx(`movimentacoes-estoque-${de}-a-${ate}`, [
        {
          nome: "Movimentações",
          colunas: [
            { titulo: "Data", chave: "data", tipo: "data", largura: 12 }, { titulo: "Tipo", chave: "tipo_texto" }, { titulo: "Item", chave: "item", largura: 28 }, { titulo: "Categoria", chave: "categoria", largura: 18 },
            { titulo: "Quantidade", chave: "quantidade", tipo: "numero" }, { titulo: "Unidade", chave: "unidade" }, { titulo: "Validade", chave: "validade", tipo: "data", largura: 12 },
            { titulo: "Origem / destino", chave: "origem_destino", largura: 36 }, { titulo: "Campanha", chave: "campanha", largura: 24 }, { titulo: "Valor estimado", chave: "valor_estimado", tipo: "moeda" },
            { titulo: "Pessoa", chave: "pessoa", largura: 28 }, { titulo: "Valor", chave: "valor", tipo: "moeda" }, { titulo: "Motivo", chave: "motivo", largura: 28 }, { titulo: "Observação", chave: "observacao", largura: 28 },
            { titulo: "Registrado por", chave: "registrado_por", largura: 22 },
          ],
          linhas: linhas.map((l) => ({
            ...l, tipo_texto: TIPO[l.tipo],
            origem_destino: l.tipo === "entrada" ? [ORIGENS_ESTOQUE[l.origem_tipo ?? ""], l.parceiro ?? l.doador].filter(Boolean).join(" - ") : l.destino ?? "",
          })),
        },
        {
          nome: "Saídas por destino",
          colunas: [{ titulo: "Destino", chave: "destino", largura: 28 }, { titulo: "Item", chave: "item", largura: 36 }, { titulo: "Quantidade", chave: "quantidade", tipo: "numero" }, { titulo: "Valor arrecadado no destino", chave: "valor", tipo: "moeda", largura: 18 }],
          linhas: resumo.porDestino.flatMap(([d, v]) => [...v.quantidade.entries()].map(([i, q], n) => ({ destino: d, item: i, quantidade: q, valor: n === 0 && v.valor ? v.valor : null }))),
        },
      ], {
        titulo: "Instituto de Ação Social Renascer · Movimentações de estoque",
        filtros: [`Período: ${dataBR(de)} a ${dataBR(ate)}`, `Item: ${itemNome ?? "todos"}`, `Tipo: ${tipo ? TIPO[tipo as MovimentoEstoque["tipo"]] : "todos"}`, `Destino: ${destinoNome ?? "todos"}`],
        aviso: linhas.some((l) => l.pessoa) ? "Contém nomes de pessoas atendidas (doações a famílias) — uso restrito (LGPD)." : undefined,
      });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    const janela = window.open("", "_blank", "width=1000,height=900");
    if (!janela) { setErro("Permita pop-ups neste site para imprimir."); return; }
    const linhasHtml = linhas.map((l) => `<tr><td>${escapar(dataBR(l.data))}</td><td>${TIPO[l.tipo]}</td><td>${escapar(l.item)}</td><td>${escapar(qtd(l.quantidade))} ${escapar(l.unidade)}</td><td>${escapar(l.validade ? dataBR(l.validade) : "")}</td><td>${escapar(detalhe(l))}</td><td>${escapar(l.registrado_por ?? "")}</td></tr>`).join("");
    const resumoHtml = resumo.porDestino.map(([d, v]) => `<p><strong>${escapar(d)}:</strong> ${[...v.quantidade.entries()].map(([i, q]) => `${escapar(i)} ${escapar(qtd(q))}`).join("; ")}${v.valor ? ` · ${escapar(moeda(v.valor))}` : ""}</p>`).join("");
    janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Movimentações de estoque</title><style>
body{font:12px/1.45 Arial,sans-serif;color:#292535;margin:28px}h1{font-size:17px;color:#332652;margin:0}.meta{color:#67766b;font-size:11px}table{width:100%;border-collapse:collapse;margin-top:12px}
th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #dce4dc;vertical-align:top}th{background:#f3eff9}h2{font-size:13px;color:#332652;margin:16px 0 4px}p{margin:2px 0}</style></head><body>
<h1>Instituto de Ação Social Renascer · Movimentações de estoque</h1><p class="meta">Período ${escapar(dataBR(de))} a ${escapar(dataBR(ate))} · ${resumo.entradas} entrada(s), ${resumo.saidas} saída(s), ${resumo.ajustes} ajuste(s)</p>
<h2>Saídas por destino</h2>${resumoHtml || "<p>Nenhuma saída no período.</p>"}
<h2>Movimentações</h2><table><thead><tr><th>Data</th><th>Tipo</th><th>Item</th><th>Quantidade</th><th>Validade</th><th>Origem / destino</th><th>Registrado por</th></tr></thead><tbody>${linhasHtml}</tbody></table>
<script>window.onload=()=>window.print()<\/script></body></html>`);
    janela.document.close();
  }

  return <section>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-44 text-sm">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-44 text-sm">Até<input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></label>
      <label className="w-48 text-sm">Item<select value={itemId} onChange={(e) => setItemId(e.target.value)}><option value="">Todos</option>{itens.map((i) => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></label>
      <label className="w-40 text-sm">Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option><option value="entrada">Entradas</option><option value="saida">Saídas</option><option value="ajuste">Ajustes</option></select></label>
      <label className="w-48 text-sm">Destino<select value={destinoId} onChange={(e) => setDestinoId(e.target.value)}><option value="">Todos</option>{destinos.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</select></label>
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!linhas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!linhas.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

    {resumo.porDestino.length > 0 && <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{resumo.porDestino.map(([d, v]) =>
      <article key={d} className="rounded-2xl border border-[#eee9e2] bg-white p-4 text-sm"><p className="font-medium">{d}</p>
        <ul className="mt-1 text-gray-600">{[...v.quantidade.entries()].map(([i, q]) => <li key={i}>{i}: {qtd(q)}</li>)}</ul>
        {v.valor > 0 && <p className="mt-1 text-[#2b6038]">{moeda(v.valor)} arrecadados</p>}</article>)}</div>}

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Data</th><th className="p-4">Tipo</th><th className="p-4">Item</th><th className="p-4">Quantidade</th><th className="p-4">Origem / destino</th><th className="p-4">Registrado por</th></tr></thead>
        <tbody>
          {linhas.map((l) => <tr key={l.id} className="border-t border-[#f0ede8]">
            <td className="p-4">{dataBR(l.data)}</td>
            <td className="p-4"><span className={`rounded-full px-2 py-0.5 text-xs ${l.tipo === "entrada" ? "bg-[#e5f4e4] text-[#2b6038]" : l.tipo === "saida" ? "bg-[#f3eef9] text-[#4b3b73]" : "bg-[#fbf4dc] text-[#6d5514]"}`}>{TIPO[l.tipo]}</span></td>
            <td className="p-4">{l.item}{l.validade && <span className="block text-xs text-gray-500">validade {dataBR(l.validade)}</span>}</td>
            <td className="p-4">{Number(l.quantidade) > 0 ? "+" : ""}{qtd(l.quantidade)} {l.unidade}</td>
            <td className="p-4">{detalhe(l) || "—"}{l.observacao && <span className="block text-xs text-gray-500">{l.observacao}</span>}</td>
            <td className="p-4 text-gray-600">{l.registrado_por}</td>
          </tr>)}
          {carregando && <tr><td colSpan={6} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !linhas.length && <tr><td colSpan={6} className="p-8 text-center text-gray-500">Nenhuma movimentação neste filtro.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
