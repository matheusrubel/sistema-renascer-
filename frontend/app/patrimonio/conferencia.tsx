"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dataBR, hojeISO } from "../atividades/util";
import { conferenciaLocal, numeroBem, registrarConferencia, type ConferenciaItem, type ConferenciaLocal } from "../../src/supabase";
import { SeloSituacao, type BemResumo, type DadosPat } from "./comum";
import { Movimentar } from "./movimentar";

type Marcacao = { encontrado: boolean | null; observacao: string };

/** Conferência por local: marca cada bem como encontrado ou não encontrado. Repetir no mesmo dia atualiza. */
export function Conferencia({ dados, token }: { dados: DadosPat; token: string }) {
  const locais = dados.locais.filter((l) => l.ativo);
  const [localId, setLocalId] = useState("");
  const [data, setData] = useState(hojeISO());
  const [conf, setConf] = useState<ConferenciaLocal | null>(null);
  const [marcas, setMarcas] = useState<Record<string, Marcacao>>({});
  const [observacao, setObservacao] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [baixa, setBaixa] = useState<BemResumo | null>(null);

  useEffect(() => { if (!localId && locais.length) setLocalId(locais[0].id); }, [localId, locais]);

  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    if (!localId || !data) { setConf(null); return; }
    setCarregando(true); setErro("");
    try {
      const c = await conferenciaLocal(localId, data, token);
      if (n !== requisicao.current) return;
      setConf(c);
      setMarcas(Object.fromEntries(c.bens.map((b) => [b.id, { encontrado: b.item ? b.item.encontrado : null, observacao: b.item?.observacao ?? "" }])));
      setObservacao(c.conferencia?.observacao ?? "");
    } catch (e) { if (n === requisicao.current) { setErro((e as Error).message); setConf(null); } }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [localId, data, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const marcar = (id: string, parcial: Partial<Marcacao>) => setMarcas((m) => ({ ...m, [id]: { ...m[id], ...parcial } }));
  const marcarTodos = () => setMarcas((m) => Object.fromEntries(Object.entries(m).map(([id, v]) => [id, { ...v, encontrado: true }])));

  async function salvar() {
    setErro(""); setAviso("");
    if (data > hojeISO()) return setErro("A data não pode ser futura.");
    const itens = Object.entries(marcas).filter(([, v]) => v.encontrado !== null).map(([bemId, v]) => ({ bemId, encontrado: Boolean(v.encontrado), observacao: v.observacao }));
    if (!itens.length) return setErro("Marque ao menos um bem.");
    setSalvando(true);
    try {
      await registrarConferencia(localId, data, observacao, itens, token);
      const faltando = itens.filter((i) => !i.encontrado).length;
      setAviso(`Conferência de ${conf?.local.nome ?? ""} em ${dataBR(data)} salva: ${itens.length - faltando} encontrado${itens.length - faltando === 1 ? "" : "s"}${faltando ? `, ${faltando} não encontrado${faltando === 1 ? "" : "s"}` : ""}.`);
      await carregar();
    } catch (e) { setErro((e as Error).message); }
    finally { setSalvando(false); }
  }

  const resumo = (b: ConferenciaItem): BemResumo => ({ id: b.id, numero: b.numero, descricao: b.descricao, localizacao_id: localId, localizacao: conf?.local.nome ?? "", situacao: b.situacao });
  const naoEncontrados = (conf?.bens ?? []).filter((b) => b.item && !b.item.encontrado);
  const pendentes = (conf?.bens ?? []).filter((b) => marcas[b.id]?.encontrado === null).length;

  const opcao = (b: ConferenciaItem, valor: boolean, rotulo: string) => {
    const ativo = marcas[b.id]?.encontrado === valor;
    return <button type="button" aria-pressed={ativo} onClick={() => marcar(b.id, { encontrado: valor })}
      className={`rounded-lg px-3 py-1 text-xs font-medium transition-colors ${ativo ? (valor ? "bg-[#2b6038] text-white" : "bg-[#9a2f2f] text-white") : "text-[#574778] hover:bg-[#f0ecf7]"}`}>{rotulo}</button>;
  };

  return <section>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-56 text-sm">Local<select value={localId} onChange={(e) => { setAviso(""); setLocalId(e.target.value); }}>
        {!locais.length && <option value="">Nenhum local ativo</option>}{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
      <label className="w-44 text-sm">Data<input type="date" value={data} max={hojeISO()} onChange={(e) => { setAviso(""); setData(e.target.value); }} /></label>
      {conf?.conferencia && <p className="text-sm text-gray-500">Já conferido nesta data por {conf.conferencia.registrado_por ?? "—"}. Salvar de novo atualiza a conferência.</p>}
    </div>

    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    {naoEncontrados.length > 0 && <div className="mt-4 rounded-2xl border border-[#f0c9c9] bg-[#fdf3f3] p-4">
      <h2 className="text-sm font-semibold text-[#9a2f2f]">Não encontrados nesta conferência</h2>
      <ul className="mt-2 space-y-1.5 text-sm">{naoEncontrados.map((b) => <li key={b.id} className="flex flex-wrap items-center justify-between gap-2">
        <span><span className="font-mono">{numeroBem(b.numero)}</span> · {b.descricao}{b.item?.observacao ? ` · ${b.item.observacao}` : ""}</span>
        <button className="btn btn-secundario" onClick={() => { setAviso(""); setBaixa(resumo(b)); }}>Registrar baixa (furto/perda)</button></li>)}</ul>
    </div>}

    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button className="btn btn-secundario" disabled={!conf?.bens.length} onClick={marcarTodos}>Marcar todos como encontrados</button>
      {conf && conf.bens.length > 0 && <span className="text-sm text-gray-500">{conf.bens.length} {conf.bens.length === 1 ? "bem" : "bens"} no local{pendentes ? ` · ${pendentes} sem marcação` : ""}</span>}
    </div>

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Nº</th><th className="p-4">Descrição</th><th className="p-4">Situação</th><th className="p-4">Última conferência</th><th className="p-4">Resultado</th><th className="p-4">Observação</th></tr></thead>
        <tbody>
          {(conf?.bens ?? []).map((b) => {
            const destaque = b.item && !b.item.encontrado;
            return <tr key={b.id} className={`border-t border-[#f0ede8] ${destaque ? "bg-[#fdf3f3]" : ""}`}>
              <td className="p-4 font-mono text-gray-600">{numeroBem(b.numero)}</td>
              <td className="p-4">{b.descricao}<span className="block text-xs text-gray-500">{b.categoria}{b.responsavel ? ` · ${b.responsavel}` : ""}</span></td>
              <td className="p-4"><SeloSituacao situacao={b.situacao} /></td>
              <td className="p-4">{b.ultima_conferencia ? dataBR(b.ultima_conferencia) : "Nunca"}</td>
              <td className="p-3"><div role="group" aria-label={`Resultado do bem ${numeroBem(b.numero)}`} className="inline-flex gap-1 rounded-xl bg-[#f6f3fa] p-1">
                {opcao(b, true, "Encontrado")}{opcao(b, false, "Não encontrado")}</div></td>
              <td className="p-3"><input aria-label={`Observação do bem ${numeroBem(b.numero)}`} value={marcas[b.id]?.observacao ?? ""} maxLength={300} placeholder="Opcional"
                onChange={(e) => marcar(b.id, { observacao: e.target.value })} /></td>
            </tr>;
          })}
          {carregando && !conf && <tr><td colSpan={6} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && conf && !conf.bens.length && <tr><td colSpan={6} className="p-8 text-center text-gray-500">Nenhum bem neste local.</td></tr>}
        </tbody>
      </table>
    </div>

    {conf && conf.bens.length > 0 && <div className="mt-4 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="block text-sm">Observação da conferência <span className="text-gray-400">(opcional)</span><input value={observacao} maxLength={500} placeholder="Ex.: Conferido com a coordenadora pedagógica" onChange={(e) => setObservacao(e.target.value)} /></label>
      <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Salvar conferência"}</button></div>
    </div>}

    {baixa && <Movimentar bem={baixa} tipo="baixa" motivoBaixaInicial="furto_perda" dados={dados} token={token} aoFechar={() => setBaixa(null)}
      aoSalvar={async (m) => { setBaixa(null); setAviso(m); await carregar(); }} />}
  </section>;
}
