"use client";

import { useEffect, useMemo, useState } from "react";
import { dataBR, hojeISO } from "../atividades/util";
import { lancarBazar, vendasBazarPendentes, type VendaBazar } from "../../src/supabase";
import { Janela, moeda, qtd } from "../estoque/comum";
import { centavos, textoConta, type DadosFin } from "./comum";

/** Lança as vendas do bazar (registradas no estoque) como uma receita de um projeto. */
export function LancarBazar({ dados, projetosAtivos, token, aoFechar, aoSalvar }: {
  dados: DadosFin; projetosAtivos: DadosFin["projetos"]; token: string; aoFechar: () => void; aoSalvar: (m: string) => Promise<void>;
}) {
  const categorias = dados.categorias.filter((c) => c.ativo && c.tipo === "receita");
  const [vendas, setVendas] = useState<VendaBazar[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [projetoId, setProjetoId] = useState("");
  const [categoriaId, setCategoriaId] = useState(() => categorias.find((c) => c.nome.trim().toLowerCase() === "bazar")?.id ?? "");
  const [contaId, setContaId] = useState("");
  const [data, setData] = useState(hojeISO());
  const [descricao, setDescricao] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    vendasBazarPendentes(token)
      .then((v) => { setVendas(v ?? []); setMarcadas(new Set((v ?? []).map((x) => x.id))); })
      .catch((e) => { setErro((e as Error).message); setVendas([]); });
  }, [token]);

  const escolhidas = useMemo(() => (vendas ?? []).filter((v) => marcadas.has(v.id)), [vendas, marcadas]);
  const total = escolhidas.reduce((s, v) => s + centavos(Number(v.valor)), 0) / 100;
  const padrao = escolhidas.length ? `Bazar: vendas de ${dataBR(escolhidas[0].data)} a ${dataBR(escolhidas[escolhidas.length - 1].data)}` : "";
  const alternar = (id: string) => setMarcadas((atual) => { const novo = new Set(atual); if (novo.has(id)) novo.delete(id); else novo.add(id); return novo; });
  const escolherProjeto = (id: string) => { setProjetoId(id); const conta = dados.projetos.find((p) => p.id === id)?.conta_id; if (conta) setContaId(conta); };

  async function salvar() {
    if (!escolhidas.length) return setErro("Escolha ao menos uma venda do bazar.");
    if (!projetoId) return setErro("Informe o projeto.");
    if (!categoriaId) return setErro("Escolha uma categoria de receita.");
    if (data > hojeISO()) return setErro("A data do lançamento não pode ser futura.");
    setSalvando(true); setErro("");
    try {
      await lancarBazar({ movimentos: escolhidas.map((v) => v.id), projetoId, categoriaId, contaId: contaId || null, data, descricao: descricao.trim() }, token);
      await aoSalvar(`Receita de ${moeda(total)} lançada no projeto ${projetosAtivos.find((p) => p.id === projetoId)?.nome ?? ""}.`);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo="Lançar bazar" aoFechar={aoFechar} larga>
    {vendas === null ? <p className="mt-4 text-sm text-gray-500">Carregando…</p> : !vendas.length ? <>
      <p className="mt-4 rounded-xl bg-[#faf9f7] p-4 text-sm text-gray-600">Nenhuma venda do bazar com valor aguardando lançamento.</p>
      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-secundario" onClick={aoFechar}>Fechar</button></div>
    </> : <>
      <p className="mt-1 text-sm text-gray-500">Vendas registradas no estoque com destino “Bazar / venda” e valor. Cada venda só pode ser lançada uma vez.</p>
      <div className="mt-4 max-h-64 overflow-y-auto rounded-xl border border-[#eee9e2]">
        <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-[#faf9f7] text-xs text-gray-500"><tr>
          <th className="p-2.5"><input type="checkbox" aria-label="Marcar todas" checked={marcadas.size === vendas.length} onChange={(e) => setMarcadas(new Set(e.target.checked ? vendas.map((v) => v.id) : []))} /></th>
          <th className="p-2.5">Data</th><th className="p-2.5">Item</th><th className="p-2.5">Quantidade</th><th className="p-2.5 text-right">Valor</th></tr></thead>
          <tbody>{vendas.map((v) => <tr key={v.id} className="border-t border-[#f0ede8]">
            <td className="p-2.5"><input type="checkbox" aria-label={`Venda de ${v.item} em ${dataBR(v.data)}`} checked={marcadas.has(v.id)} onChange={() => alternar(v.id)} /></td>
            <td className="p-2.5">{dataBR(v.data)}</td><td className="p-2.5">{v.item}{v.observacao && <span className="block text-xs text-gray-500">{v.observacao}</span>}</td>
            <td className="p-2.5">{qtd(v.quantidade)} {v.unidade}</td><td className="p-2.5 text-right">{moeda(v.valor)}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="mt-2 text-right text-sm" aria-live="polite">{escolhidas.length} venda(s) · Total <strong data-total-bazar>{moeda(total)}</strong></p>
      <div className="form-grade mt-3 sm:grid-cols-2">
        <label className="text-sm">Projeto<select value={projetoId} onChange={(e) => escolherProjeto(e.target.value)}><option value="">Selecione</option>{projetosAtivos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <label className="text-sm">Categoria<select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}><option value="">Selecione</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="text-sm">Conta bancária <span className="text-gray-400">(opcional)</span><select value={contaId} onChange={(e) => setContaId(e.target.value)}><option value="">Nenhuma</option>{dados.contas.filter((c) => c.ativo || c.id === contaId).map((c) => <option key={c.id} value={c.id}>{textoConta(c)}</option>)}</select></label>
        <label className="text-sm">Data<input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></label>
        <label className="text-sm sm:col-span-2">Descrição <span className="text-gray-400">(opcional)</span><input value={descricao} maxLength={200} placeholder={padrao} onChange={(e) => setDescricao(e.target.value)} /></label>
      </div>
      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-primario" disabled={salvando || !escolhidas.length} onClick={() => void salvar()}>{salvando ? "Lançando…" : `Lançar ${moeda(total)}`}</button>
        <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
    </>}
  </Janela>;
}
