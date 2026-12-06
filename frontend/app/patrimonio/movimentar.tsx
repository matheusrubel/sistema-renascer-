"use client";

import { useState } from "react";
import { useDialogos } from "@/components/dialogos";
import { hojeISO } from "../atividades/util";
import { MOTIVOS_BAIXA, SITUACOES_BEM, movimentarBem, numeroBem, type MotivoBaixa, type SituacaoBem, type TipoMovBem } from "../../src/supabase";
import { Janela } from "../estoque/comum";
import { SeloSituacao, type BemResumo, type DadosPat } from "./comum";

export type TipoMovimentar = Exclude<TipoMovBem, "entrada">;
const TITULOS: Record<TipoMovimentar, string> = { transferencia: "Transferir bem", situacao: "Mudar situação", baixa: "Dar baixa", reativacao: "Reativar bem" };
const SITUACOES_ATIVAS: SituacaoBem[] = ["em_uso", "guardado", "manutencao"];

/** Transferência, mudança de situação, baixa e reativação: um componente para os quatro tipos. */
export function Movimentar({ bem, tipo, dados, token, aoFechar, aoSalvar, motivoBaixaInicial }: {
  bem: BemResumo; tipo: TipoMovimentar; dados: DadosPat; token: string; aoFechar: () => void; aoSalvar: (mensagem: string) => Promise<void> | void;
  motivoBaixaInicial?: MotivoBaixa;
}) {
  const { confirmar } = useDialogos();
  const [data, setData] = useState(hojeISO());
  const [localId, setLocalId] = useState(tipo === "reativacao" ? bem.localizacao_id : "");
  const [situacao, setSituacao] = useState<SituacaoBem | "">(tipo === "reativacao" ? "em_uso" : "");
  const [motivoBaixa, setMotivoBaixa] = useState<MotivoBaixa | "">(motivoBaixaInicial ?? "");
  const [motivo, setMotivo] = useState("");
  const [responsavel, setResponsavel] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const locais = dados.locais.filter((l) => l.ativo && (tipo !== "transferencia" || l.id !== bem.localizacao_id));
  const situacoes = SITUACOES_ATIVAS.filter((s) => tipo !== "situacao" || s !== bem.situacao);

  function validar(): string {
    if (!data) return "Informe a data.";
    if (data > hojeISO()) return "A data não pode ser futura.";
    if (tipo === "transferencia" && !localId) return "Escolha o novo local.";
    if (tipo === "situacao" && !situacao) return "Escolha a nova situação.";
    if (tipo === "baixa" && !motivoBaixa) return "Escolha o motivo da baixa.";
    if (tipo === "reativacao" && !situacao) return "Escolha a situação do bem reativado.";
    if (tipo === "reativacao" && !localId) return "Escolha a localização.";
    if (!motivo.trim()) return "Informe o motivo.";
    return "";
  }

  async function salvar() {
    const problema = validar();
    if (problema) return setErro(problema);
    setErro("");
    if (tipo === "baixa" && !(await confirmar({ titulo: `Dar baixa no bem ${numeroBem(bem.numero)}`, mensagem: "O bem sai do inventário ativo. O histórico é mantido.", confirmar: "Dar baixa", perigo: true }))) return;
    setSalvando(true);
    try {
      await movimentarBem(bem.id, {
        tipo, data, motivo, responsavel,
        localizacaoId: tipo === "transferencia" || tipo === "reativacao" ? localId : null,
        situacao: tipo === "situacao" || tipo === "reativacao" ? (situacao || null) : null,
        motivoBaixa: tipo === "baixa" ? (motivoBaixa || null) : null,
      }, token);
      const nome = `Bem ${numeroBem(bem.numero)}`;
      const destino = dados.locais.find((l) => l.id === localId)?.nome ?? "";
      await aoSalvar(tipo === "transferencia" ? `${nome} transferido para ${destino}.`
        : tipo === "situacao" ? `${nome}: situação alterada para ${SITUACOES_BEM[situacao as SituacaoBem].toLowerCase()}.`
        : tipo === "baixa" ? `${nome} baixado (${MOTIVOS_BAIXA[motivoBaixa as MotivoBaixa].toLowerCase()}).`
        : `${nome} reativado em ${destino}.`);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo={`${TITULOS[tipo]} · ${numeroBem(bem.numero)}`} aoFechar={aoFechar}>
    <p className="mt-2 text-sm text-gray-600">{bem.descricao} · {bem.localizacao} · <SeloSituacao situacao={bem.situacao} /></p>
    <div className="form-grade mt-4 sm:grid-cols-2">
      <label className="text-sm">Data<input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></label>
      {tipo === "transferencia" && <label className="text-sm">Novo local<select value={localId} onChange={(e) => setLocalId(e.target.value)}>
        <option value="">Selecione</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>}
      {(tipo === "situacao" || tipo === "reativacao") && <label className="text-sm">{tipo === "situacao" ? "Nova situação" : "Situação"}<select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoBem | "")}>
        <option value="">Selecione</option>{situacoes.map((s) => <option key={s} value={s}>{SITUACOES_BEM[s]}</option>)}</select></label>}
      {tipo === "reativacao" && <label className="text-sm">Localização<select value={localId} onChange={(e) => setLocalId(e.target.value)}>
        <option value="">Selecione</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>}
      {tipo === "baixa" && <label className="text-sm">Motivo da baixa<select value={motivoBaixa} onChange={(e) => setMotivoBaixa(e.target.value as MotivoBaixa | "")}>
        <option value="">Selecione</option>{Object.entries(MOTIVOS_BAIXA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>}
      <label className="text-sm sm:col-span-2">Motivo<textarea rows={3} value={motivo} maxLength={500} placeholder={tipo === "baixa" ? "Ex.: Não encontrado na conferência de junho" : "Descreva o motivo"} onChange={(e) => setMotivo(e.target.value)} /></label>
      <label className="text-sm sm:col-span-2">Responsável <span className="text-gray-400">(opcional)</span><input value={responsavel} maxLength={120} placeholder="Quem responde pelo bem a partir de agora" onChange={(e) => setResponsavel(e.target.value)} /></label>
    </div>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    <div className="form-acoes">
      <button className={`btn ${tipo === "baixa" ? "btn-perigo" : "btn-primario"}`} disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : TITULOS[tipo]}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button>
    </div>
  </Janela>;
}
