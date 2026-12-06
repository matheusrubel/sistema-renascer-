"use client";

import { useState } from "react";
import { Clock, Pencil, Power, PowerOff } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import { salvarEpoca, type Epoca } from "../../src/supabase";
import { mensagemDe } from "./comum";

/** Aba "Épocas" (coordenação e administrativo): adicionar, renomear e ativar/desativar. */
export function Epocas({ epocas, token, aoMudar }: { epocas: Epoca[]; token: string; aoMudar: () => Promise<void> }) {
  const { perguntar, confirmar } = useDialogos();
  const [nova, setNova] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [historico, setHistorico] = useState<Epoca | null>(null);

  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    setErro(""); setAviso("");
    try { await acao(); setAviso(mensagem); await aoMudar(); return true; }
    catch (e) { setErro(mensagemDe(e)); return false; }
  }

  async function adicionar() {
    if (nova.trim().length < 2) { setAviso(""); return setErro("Informe o nome da época."); }
    if (await executar(() => salvarEpoca(null, nova, true, token), `Época “${nova.trim()}” criada.`)) setNova("");
  }
  async function renomear(e: Epoca) {
    const nome = await perguntar({ titulo: "Renomear época", mensagem: "O novo nome vale para os parceiros já ligados a esta época.", rotulo: "Nome", valorInicial: e.nome, obrigatorio: true, confirmar: "Salvar" });
    if (nome === null || nome.trim() === e.nome) return;
    await executar(() => salvarEpoca(e.id, nome, e.ativo, token), "Nome atualizado.");
  }
  async function alternar(e: Epoca) {
    if (e.ativo && !(await confirmar({ titulo: "Desativar época", mensagem: `“${e.nome}” deixa de aparecer no cadastro de novos parceiros. Os parceiros já ligados continuam com ela.`, confirmar: "Desativar", perigo: true }))) return;
    await executar(() => salvarEpoca(e.id, e.nome, !e.ativo, token), e.ativo ? "Época desativada." : "Época reativada.");
  }

  return <section className="space-y-4">
    {erro && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    <p className="rounded-xl bg-[#f3eef9] p-3 text-sm text-[#4b3b73]">As épocas iniciais são de teste: o Instituto ajusta para as campanhas reais.</p>
    <article className="max-w-2xl rounded-2xl border border-[#eee9e2] bg-white p-5">
      <h2 className="text-lg font-semibold">Épocas de doação</h2>
      <div className="mt-3 flex gap-2"><input aria-label="Nova época" value={nova} maxLength={60} placeholder="Ex.: Campanha do agasalho" onChange={(e) => setNova(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") void adicionar(); }} />
        <button className="btn btn-secundario" onClick={() => void adicionar()}>Adicionar</button></div>
      <ul className="mt-3 divide-y divide-[#f0ede8] text-sm">{epocas.map((e) => <li key={e.id} className="flex items-center justify-between py-2">
        <span className={e.ativo ? "" : "text-gray-400"}>{e.nome}{!e.ativo && " (desativada)"}</span>
        <span className="flex gap-0.5">
          <BotaoIcone rotulo="Renomear época" icone={<Pencil size={16} />} aoClicar={() => void renomear(e)} />
          <BotaoIcone rotulo={e.ativo ? "Desativar época" : "Reativar época"} icone={e.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={e.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternar(e)} />
          <BotaoIcone rotulo="Histórico" icone={<Clock size={16} />} aoClicar={() => setHistorico(e)} />
        </span></li>)}
        {!epocas.length && <li className="py-4 text-center text-gray-500">Nenhuma época cadastrada.</li>}</ul>
    </article>
    {historico && <HistoricoAlteracoes tabela="parc_epocas" registroId={historico.id} titulo={`Histórico · ${historico.nome}`} token={token}
      aoFechar={() => setHistorico(null)} rotulos={{ nome: "Nome", ativo: "Situação" }} />}
  </section>;
}
