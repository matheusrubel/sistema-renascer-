"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import {
  ETAPAS_PROSPECCAO, TIPOS_DOACAO, TIPOS_PARCEIRO, obterParceiro, salvarParceiro,
  type ContatoParceiro, type Epoca, type EtapaProspeccao, type TipoDoacao, type TipoParceiro,
} from "../../src/supabase";
import { mascararDocumento, mensagemDe } from "./comum";

type LinhaContato = ContatoParceiro & { chave: string };
let sequencia = 0;
const novaChave = () => `c${++sequencia}`;
const contatoVazio = (principal: boolean): LinhaContato => ({ chave: novaChave(), id: null, nome: "", cargo: "", telefone: "", email: "", principal });
const EMAIL = /^[^@\s]+@[^@\s]+$/;

/** Cadastro e edição do parceiro, com contatos e épocas de doação. */
export function ParceiroForm({ parceiroId, epocas, token, aoSalvar, aoCancelar }: {
  parceiroId?: string; epocas: Epoca[]; token: string; aoSalvar: (mensagem: string) => void; aoCancelar: () => void;
}) {
  const [carregando, setCarregando] = useState(!!parceiroId);
  const [tipo, setTipo] = useState<TipoParceiro>("empresa");
  const [nome, setNome] = useState("");
  const [documento, setDocumento] = useState("");
  const [endereco, setEndereco] = useState("");
  const [cidade, setCidade] = useState("");
  const [tipos, setTipos] = useState<TipoDoacao[]>([]);
  const [escolhidas, setEscolhidas] = useState<string[]>([]);
  const [etapa, setEtapa] = useState<EtapaProspeccao>("parceiro");
  const [proximo, setProximo] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [ativo, setAtivo] = useState(true);
  const [contatos, setContatos] = useState<LinhaContato[]>([contatoVazio(true)]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!parceiroId) return;
    let vivo = true;
    obterParceiro(parceiroId, token).then((d) => {
      if (!vivo) return;
      const p = d.parceiro;
      setTipo(p.tipo); setNome(p.nome); setDocumento(mascararDocumento(p.documento)); setEndereco(p.endereco ?? ""); setCidade(p.cidade ?? "");
      setTipos(p.tipos_doacao ?? []); setEscolhidas(d.epocas.map((e) => e.id)); setEtapa(p.etapa); setProximo(p.proximo_contato ?? "");
      setObservacoes(p.observacoes ?? ""); setAtivo(p.ativo);
      setContatos(d.contatos.map((c) => ({ ...c, chave: novaChave(), cargo: c.cargo ?? "", telefone: c.telefone ?? "", email: c.email ?? "" })));
      setCarregando(false);
    }).catch((e) => { if (vivo) { setErro(mensagemDe(e)); setCarregando(false); } });
    return () => { vivo = false; };
  }, [parceiroId, token]);

  const alternar = <T,>(lista: T[], valor: T) => (lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]);
  const mudarContato = (chave: string, campo: keyof ContatoParceiro, valor: string | boolean) =>
    setContatos((atual) => atual.map((c) => (c.chave === chave ? { ...c, [campo]: valor } : campo === "principal" && valor === true ? { ...c, principal: false } : c)));
  const removerContato = (chave: string) => setContatos((atual) => {
    const resto = atual.filter((c) => c.chave !== chave);
    return resto.length && !resto.some((c) => c.principal) ? resto.map((c, i) => (i === 0 ? { ...c, principal: true } : c)) : resto;
  });

  function validar(): string {
    if (nome.trim().length < 2) return "Informe o nome do parceiro.";
    const digitos = documento.replace(/\D/g, "");
    if (digitos && digitos.length !== 11 && digitos.length !== 14) return "CPF deve ter 11 dígitos e CNPJ 14.";
    for (const c of contatos) {
      if (c.nome.trim().length < 2) return "Informe o nome de cada contato.";
      if (c.email?.trim() && !EMAIL.test(c.email.trim())) return "E-mail do contato inválido.";
    }
    if (contatos.filter((c) => c.principal).length > 1) return "Marque só um contato principal.";
    return "";
  }

  async function salvar() {
    const problema = validar();
    if (problema) return setErro(problema);
    setSalvando(true); setErro("");
    try {
      await salvarParceiro({ id: parceiroId ?? null, tipo, nome, documento, endereco, cidade, tiposDoacao: tipos, observacoes, etapa, proximoContato: proximo || null, ativo },
        contatos.map(({ chave: _chave, ...c }) => c), escolhidas, token);
      aoSalvar(parceiroId ? `Parceiro “${nome.trim()}” atualizado.` : `Parceiro “${nome.trim()}” cadastrado.`);
    } catch (e) { setErro(mensagemDe(e)); setSalvando(false); }
  }

  const epocasVisiveis = epocas.filter((e) => e.ativo || escolhidas.includes(e.id));
  const chip = (marcado: boolean) => `flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors ${marcado ? "border-[#332652] bg-[#f3eef9] text-[#332652]" : "border-[#e1dbea] bg-white text-gray-700 hover:bg-[#f6f3fa]"}`;

  return <section>
    <button className="btn btn-link mb-4" onClick={aoCancelar}><ArrowLeft size={16} />Voltar aos parceiros</button>
    <div className="rounded-2xl border border-[#eee9e2] bg-white p-6">
      <h1 className="text-2xl font-semibold">{parceiroId ? "Editar parceiro" : "Novo parceiro"}</h1>
      <p className="mt-1 text-sm text-gray-500">Empresas, pessoas e órgãos que doam ou podem doar ao Instituto.</p>
      {carregando ? <p className="mt-6 text-sm text-gray-500">Carregando…</p> : <>
        <div className="form-grade mt-6 sm:grid-cols-2">
          <label className="text-sm">Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value as TipoParceiro)}>{Object.entries(TIPOS_PARCEIRO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
          <label className="text-sm">Nome<input value={nome} maxLength={150} placeholder={tipo === "pessoa" ? "Nome completo" : "Razão social ou nome fantasia"} onChange={(e) => setNome(e.target.value)} /></label>
          <label className="text-sm">CPF/CNPJ <span className="text-gray-400">(opcional)</span><input inputMode="numeric" value={documento} placeholder="Só números" onChange={(e) => setDocumento(mascararDocumento(e.target.value))} /></label>
          <label className="text-sm">Cidade<input value={cidade} maxLength={80} onChange={(e) => setCidade(e.target.value)} /></label>
          <label className="text-sm sm:col-span-2">Endereço <span className="text-gray-400">(opcional)</span><input value={endereco} maxLength={200} onChange={(e) => setEndereco(e.target.value)} /></label>

          <fieldset className="sm:col-span-2"><legend className="text-sm">Tipos de doação</legend>
            <div className="mt-2 flex flex-wrap gap-2">{(Object.entries(TIPOS_DOACAO) as [TipoDoacao, string][]).map(([v, r]) =>
              <label key={v} className={chip(tipos.includes(v))}><input type="checkbox" className="h-4 w-4 accent-[#332652]" checked={tipos.includes(v)} onChange={() => setTipos(alternar(tipos, v))} />{r}</label>)}</div>
          </fieldset>
          <fieldset className="sm:col-span-2"><legend className="text-sm">Épocas em que costuma doar</legend>
            {epocasVisiveis.length ? <div className="mt-2 flex flex-wrap gap-2">{epocasVisiveis.map((e) =>
              <label key={e.id} className={chip(escolhidas.includes(e.id))}><input type="checkbox" className="h-4 w-4 accent-[#332652]" checked={escolhidas.includes(e.id)} onChange={() => setEscolhidas(alternar(escolhidas, e.id))} />{e.nome}{!e.ativo && " (desativada)"}</label>)}</div>
              : <p className="mt-2 text-sm text-gray-500">Nenhuma época ativa. Cadastre na aba “Épocas”.</p>}
          </fieldset>

          <label className="text-sm">Etapa da prospecção<select value={etapa} onChange={(e) => setEtapa(e.target.value as EtapaProspeccao)}>{Object.entries(ETAPAS_PROSPECCAO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
          <label className="text-sm">Próximo contato <span className="text-gray-400">(opcional)</span><input type="date" value={proximo} onChange={(e) => setProximo(e.target.value)} /></label>
          <label className="text-sm sm:col-span-2">Observações <span className="text-gray-400">(opcional)</span><textarea rows={3} value={observacoes} maxLength={2000} onChange={(e) => setObservacoes(e.target.value)} /></label>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Contatos</h2>
          <button type="button" className="btn btn-secundario" onClick={() => setContatos((atual) => [...atual, contatoVazio(!atual.length)])}><Plus size={15} />Adicionar contato</button></div>
        {contatos.length ? <div className="mt-3 space-y-3">{contatos.map((c, i) => <div key={c.chave} className="rounded-xl border border-[#eee9e2] p-3" data-contato={i}>
          <div className="grid gap-3 sm:grid-cols-[1.4fr_1fr_1fr_1.4fr_auto_auto] sm:items-end">
            <label className="text-sm">Nome do contato<input value={c.nome} maxLength={120} onChange={(e) => mudarContato(c.chave, "nome", e.target.value)} /></label>
            <label className="text-sm">Cargo<input value={c.cargo ?? ""} maxLength={80} onChange={(e) => mudarContato(c.chave, "cargo", e.target.value)} /></label>
            <label className="text-sm">Telefone<input value={c.telefone ?? ""} maxLength={30} inputMode="tel" onChange={(e) => mudarContato(c.chave, "telefone", e.target.value)} /></label>
            <label className="text-sm">E-mail<input value={c.email ?? ""} maxLength={120} inputMode="email" onChange={(e) => mudarContato(c.chave, "email", e.target.value)} /></label>
            <label className="flex items-center gap-2 pb-2 text-sm"><input type="radio" name="contato-principal" className="h-4 w-4 accent-[#332652]" checked={c.principal} onChange={() => mudarContato(c.chave, "principal", true)} />Principal</label>
            <div className="pb-1"><BotaoIcone rotulo="Remover contato" icone={<Trash2 size={16} />} tom="perigo" aoClicar={() => removerContato(c.chave)} /></div>
          </div>
        </div>)}</div> : <p className="mt-3 text-sm text-gray-500">Nenhum contato. Use “Adicionar contato”.</p>}
        {parceiroId && <p className="mt-2 text-xs text-gray-500">O contato removido sai da lista, mas continua guardado no histórico.</p>}
      </>}

      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <div className="form-acoes">
        <button className="btn btn-primario" disabled={salvando || carregando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Salvar parceiro"}</button>
        <button className="btn btn-secundario" disabled={salvando} onClick={aoCancelar}>Cancelar</button>
      </div>
    </div>
  </section>;
}
