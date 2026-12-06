"use client";

import { useState } from "react";
import { hojeISO } from "../atividades/util";
import { SITUACOES_CAMPANHA, salvarCampanha, type Campanha, type SituacaoCampanha } from "../../src/supabase";
import { Janela } from "../estoque/comum";
import { paraNumero } from "../financeiro/comum";

const valorTexto = (v: number | null | undefined) => (v === null || v === undefined ? "" : Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

/** Cadastro e edição da campanha (nome, descrição, meta, período, responsável e situação). */
export function CampanhaForm({ campanha, token, aoFechar, aoSalvar }: {
  campanha: Partial<Campanha> | null; token: string; aoFechar: () => void; aoSalvar: (mensagem: string) => Promise<void>;
}) {
  const [nome, setNome] = useState(campanha?.nome ?? "");
  const [descricao, setDescricao] = useState(campanha?.descricao ?? "");
  const [meta, setMeta] = useState(valorTexto(campanha?.meta));
  const [inicio, setInicio] = useState(campanha?.inicio ?? hojeISO());
  const [fim, setFim] = useState(campanha?.fim ?? "");
  const [responsavel, setResponsavel] = useState(campanha?.responsavel ?? "");
  const [situacao, setSituacao] = useState<SituacaoCampanha>(campanha?.situacao ?? "ativa");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  function validar(valorMeta: number): string {
    if (nome.trim().length < 2) return "Informe o nome da campanha.";
    if (Number.isNaN(valorMeta) || valorMeta <= 0) return "A meta deve ser maior que zero.";
    if (!inicio || !fim) return "Informe o início e o fim.";
    if (fim < inicio) return "O fim não pode ser antes do início.";
    return "";
  }

  async function salvar() {
    const valorMeta = paraNumero(meta);
    const problema = validar(valorMeta);
    if (problema) return setErro(problema);
    setSalvando(true); setErro("");
    try {
      await salvarCampanha({ id: campanha?.id ?? null, nome: nome.trim(), descricao, meta: valorMeta, inicio, fim, responsavel, situacao }, token);
      await aoSalvar(campanha?.id ? `Campanha “${nome.trim()}” atualizada.` : `Campanha “${nome.trim()}” cadastrada.`);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo={campanha?.id ? "Editar campanha" : "Nova campanha"} aoFechar={aoFechar}>
    <div className="form-grade mt-5 sm:grid-cols-2">
      <label className="text-sm sm:col-span-2">Nome<input value={nome} maxLength={120} placeholder="Ex.: Campanha de Natal" onChange={(e) => setNome(e.target.value)} /></label>
      <label className="text-sm sm:col-span-2">Descrição <span className="text-gray-400">(opcional)</span><textarea rows={2} value={descricao} maxLength={1000} onChange={(e) => setDescricao(e.target.value)} /></label>
      <label className="text-sm">Meta (R$)<input inputMode="decimal" value={meta} placeholder="Ex.: 5.000,00" onChange={(e) => setMeta(e.target.value)} /></label>
      <label className="text-sm">Situação<select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoCampanha)}>
        {Object.entries(SITUACOES_CAMPANHA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <label className="text-sm">Início<input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
      <label className="text-sm">Fim<input type="date" value={fim} min={inicio || undefined} onChange={(e) => setFim(e.target.value)} /></label>
      <label className="text-sm sm:col-span-2">Responsável <span className="text-gray-400">(opcional)</span><input value={responsavel} maxLength={120} placeholder="Nome de quem coordena a campanha" onChange={(e) => setResponsavel(e.target.value)} /></label>
    </div>
    <p className="mt-3 text-xs text-gray-500">Só campanhas ativas ou encerradas recebem receitas e entradas de estoque. Planejadas e canceladas não recebem doações.</p>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Salvar campanha"}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
  </Janela>;
}
