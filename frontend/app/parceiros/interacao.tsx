"use client";

import { useState } from "react";
import { hojeISO } from "../atividades/util";
import { ETAPAS_PROSPECCAO, TIPOS_CONTATO, registrarInteracao, type EtapaProspeccao, type TipoContato } from "../../src/supabase";
import { Janela } from "../estoque/comum";
import { mensagemDe } from "./comum";

/** Modal "Registrar contato": grava a interação e atualiza a etapa e o próximo contato do parceiro. */
export function RegistrarContato({ parceiro, token, aoFechar, aoSalvar }: {
  parceiro: { id: string; nome: string; etapa: EtapaProspeccao; proximo_contato?: string | null };
  token: string; aoFechar: () => void; aoSalvar: (mensagem: string) => void | Promise<void>;
}) {
  const [data, setData] = useState(hojeISO());
  const [tipo, setTipo] = useState<TipoContato>("telefone");
  const [resumo, setResumo] = useState("");
  const [etapa, setEtapa] = useState<EtapaProspeccao>(parceiro.etapa);
  const [proximo, setProximo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!data) return setErro("Informe a data do contato.");
    if (data > hojeISO()) return setErro("A data não pode ser futura.");
    if (resumo.trim().length < 2) return setErro("Escreva o resumo do contato.");
    if (proximo && proximo <= data) return setErro("O próximo contato deve ser depois da data da interação.");
    setSalvando(true); setErro("");
    try {
      await registrarInteracao({ parceiroId: parceiro.id, data, tipo, resumo, etapa: etapa === parceiro.etapa ? null : etapa, proximoContato: proximo || null }, token);
      await aoSalvar(`Contato com ${parceiro.nome} registrado.`);
    } catch (e) { setErro(mensagemDe(e)); setSalvando(false); }
  }

  return <Janela titulo={`Registrar contato · ${parceiro.nome}`} aoFechar={aoFechar}>
    <div className="form-grade mt-5 sm:grid-cols-2">
      <label className="text-sm">Data do contato<input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></label>
      <label className="text-sm">Tipo de contato<select value={tipo} onChange={(e) => setTipo(e.target.value as TipoContato)}>{Object.entries(TIPOS_CONTATO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <label className="text-sm sm:col-span-2">Resumo<textarea rows={4} value={resumo} maxLength={2000} placeholder="O que foi conversado e combinado" onChange={(e) => setResumo(e.target.value)} /></label>
      <label className="text-sm">Etapa da prospecção<select value={etapa} onChange={(e) => setEtapa(e.target.value as EtapaProspeccao)}>{Object.entries(ETAPAS_PROSPECCAO).map(([v, r]) => <option key={v} value={v}>{r}{v === parceiro.etapa ? " (atual)" : ""}</option>)}</select></label>
      <label className="text-sm">Próximo contato <span className="text-gray-400">(opcional)</span><input type="date" value={proximo} min={data} onChange={(e) => setProximo(e.target.value)} /></label>
    </div>
    {parceiro.proximo_contato && !proximo && <p className="mt-3 text-xs text-gray-500">Sem próximo contato, a data marcada antes para este parceiro é apagada.</p>}
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Registrar contato"}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
  </Janela>;
}
