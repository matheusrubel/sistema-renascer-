"use client";

import { useEffect, useState } from "react";
import { Archive, Clock, FileText, FolderArchive, Lock, LockOpen, Pencil } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import { dataBR } from "../atividades/util";
import {
  SITUACOES_PROJETO, alterarSituacaoProjeto, finProjetoDetalhe, salvarProjetoFin,
  type ProjetoDetalhe, type ProjetoFin, type SituacaoProjeto,
} from "../../src/supabase";
import { Janela, moeda } from "../estoque/comum";
import { paraNumero, textoConta, type DadosFin } from "./comum";
import type { FiltroRelatorio } from "./relatorios";

type Form = { id: string | null; nome: string; finalidade: string; financiador: string; contaId: string; valorPrevisto: string; inicio: string; fim: string };
type Filtro = "ativos_encerrados" | SituacaoProjeto | "todos";
const SELO: Record<SituacaoProjeto, string> = { ativo: "bg-[#e5f4e4] text-[#2b6038]", encerrado: "bg-[#fbf4dc] text-[#6d5514]", arquivado: "bg-[#f0ede8] text-gray-600" };
const ROTULOS: Record<string, string> = {
  nome: "Nome", finalidade: "Finalidade", financiador: "Financiador/fonte", conta_id: "Conta", valor_previsto: "Valor previsto",
  inicio: "Início", fim: "Fim", situacao: "Situação",
};

export function Projetos({ dados, token, aoMudar, aoPrestarContas }: {
  dados: DadosFin; token: string; aoMudar: () => Promise<void>; aoPrestarContas: (f: FiltroRelatorio) => void;
}) {
  const { perguntar } = useDialogos();
  const [filtro, setFiltro] = useState<Filtro>("ativos_encerrados");
  const [form, setForm] = useState<Form | null>(null);
  const [historico, setHistorico] = useState<ProjetoFin | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [salvando, setSalvando] = useState(false);
  const saldo = (id: string) => Number(dados.painel?.projetos.find((p) => p.id === id)?.saldo ?? 0);
  const visiveis = dados.projetos.filter((p) => filtro === "todos" || (filtro === "ativos_encerrados" ? p.situacao !== "arquivado" : p.situacao === filtro));

  async function salvar() {
    if (!form) return;
    const valorPrevisto = form.valorPrevisto.trim() ? paraNumero(form.valorPrevisto) : 0;
    if (form.nome.trim().length < 2) return setErro("Informe o nome do projeto.");
    if (!form.inicio || !form.fim) return setErro("Informe o início e o fim da vigência.");
    if (form.fim < form.inicio) return setErro("O fim da vigência não pode ser antes do início.");
    if (Number.isNaN(valorPrevisto)) return setErro("Valor previsto inválido.");
    if (valorPrevisto < 0) return setErro("O valor previsto não pode ser negativo.");
    setSalvando(true); setErro("");
    try {
      await salvarProjetoFin({ id: form.id, nome: form.nome, finalidade: form.finalidade, financiador: form.financiador, contaId: form.contaId || null, valorPrevisto, inicio: form.inicio, fim: form.fim }, token);
      setForm(null); setAviso(form.id ? "Projeto atualizado." : `Projeto “${form.nome.trim()}” cadastrado.`); await aoMudar();
    } catch (e) { setErro((e as Error).message); }
    finally { setSalvando(false); }
  }

  async function mudar(p: ProjetoFin, para: SituacaoProjeto, titulo: string, mensagem: string, confirmar: string) {
    setErro(""); setAviso("");
    const motivo = await perguntar({ titulo, mensagem, rotulo: "Motivo", obrigatorio: true, confirmar });
    if (motivo === null) return;
    try { await alterarSituacaoProjeto(p.id, para, motivo, token); setAviso(`Projeto “${p.nome}”: ${SITUACOES_PROJETO[para].toLowerCase()}.`); await aoMudar(); }
    catch (e) { setErro((e as Error).message); }
  }

  const abrirForm = (p?: ProjetoFin) => { setErro(""); setAviso(""); setForm(p
    ? { id: p.id, nome: p.nome, finalidade: p.finalidade ?? "", financiador: p.financiador ?? "", contaId: p.conta_id ?? "", valorPrevisto: String(p.valor_previsto ?? "").replace(".", ","), inicio: p.inicio, fim: p.fim }
    : { id: null, nome: "", finalidade: "", financiador: "", contaId: "", valorPrevisto: "", inicio: "", fim: "" }); };

  return <section>
    <div className="flex flex-wrap items-end justify-between gap-3">
      <label className="w-60 text-sm">Situação<select value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
        <option value="ativos_encerrados">Ativos e encerrados</option><option value="ativo">Ativos</option><option value="encerrado">Encerrados</option>
        <option value="arquivado">Arquivados</option><option value="todos">Todos</option></select></label>
      <button className="btn btn-primario" onClick={() => abrirForm()}>Novo projeto</button>
    </div>
    {erro && !form && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Projeto</th><th className="p-4">Vigência</th><th className="p-4 text-right">Previsto</th><th className="p-4 text-right">Saldo</th><th className="p-4">Situação</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {visiveis.map((p) => <tr key={p.id} className="border-t border-[#f0ede8]">
            <td className="p-4"><span className="font-medium">{p.nome}</span>{p.financiador && <span className="block text-xs text-gray-500">{p.financiador}</span>}</td>
            <td className="p-4">{dataBR(p.inicio)} a {dataBR(p.fim)}</td>
            <td className="p-4 text-right">{moeda(p.valor_previsto)}</td>
            <td className="p-4 text-right font-medium">{moeda(saldo(p.id))}</td>
            <td className="p-4"><span className={`rounded-full px-2 py-0.5 text-xs ${SELO[p.situacao]}`}>{SITUACOES_PROJETO[p.situacao]}</span></td>
            <td className="p-3"><div className="flex items-center gap-0.5">
              {p.situacao === "ativo" && <BotaoIcone rotulo="Editar" icone={<Pencil size={16} />} aoClicar={() => abrirForm(p)} />}
              {p.situacao === "ativo" && <BotaoIcone rotulo="Encerrar" icone={<Lock size={16} />} tom="perigo"
                aoClicar={() => void mudar(p, "encerrado", `Encerrar “${p.nome}”`, `O saldo de ${moeda(saldo(p.id))} permanece registrado; o projeto não recebe novos lançamentos.`, "Encerrar")} />}
              {p.situacao === "encerrado" && <BotaoIcone rotulo="Reabrir" icone={<LockOpen size={16} />} tom="sucesso"
                aoClicar={() => void mudar(p, "ativo", `Reabrir “${p.nome}”`, "O projeto volta a receber lançamentos (por exemplo, num termo aditivo).", "Reabrir")} />}
              {p.situacao === "encerrado" && <BotaoIcone rotulo="Arquivar" icone={<Archive size={16} />}
                aoClicar={() => void mudar(p, "arquivado", `Arquivar “${p.nome}”`, "O projeto sai das listas do dia a dia; os lançamentos e relatórios continuam disponíveis.", "Arquivar")} />}
              {p.situacao === "arquivado" && <BotaoIcone rotulo="Desarquivar" icone={<FolderArchive size={16} />}
                aoClicar={() => void mudar(p, "encerrado", `Desarquivar “${p.nome}”`, "O projeto volta à situação “Encerrado”.", "Desarquivar")} />}
              <BotaoIcone rotulo="Histórico" icone={<Clock size={16} />} aoClicar={() => setHistorico(p)} />
              <BotaoIcone rotulo="Prestação de contas" icone={<FileText size={16} />} aoClicar={() => aoPrestarContas({ projetoId: p.id, de: p.inicio, ate: p.fim })} />
            </div></td>
          </tr>)}
          {!visiveis.length && <tr><td colSpan={6} className="p-10 text-center text-gray-500">{dados.projetos.length ? "Nenhum projeto nesta situação." : "Nenhum projeto cadastrado. Comece pelo projeto “Recursos próprios”."}</td></tr>}
        </tbody>
      </table>
    </div>

    {form && <Janela titulo={form.id ? "Editar projeto" : "Novo projeto"} aoFechar={() => setForm(null)}>
      <div className="form-grade mt-5 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Nome<input value={form.nome} maxLength={150} placeholder="Ex.: Recursos próprios" onChange={(e) => setForm({ ...form, nome: e.target.value })} /></label>
        <label className="text-sm sm:col-span-2">Finalidade <span className="text-gray-400">(opcional)</span><textarea rows={3} value={form.finalidade} onChange={(e) => setForm({ ...form, finalidade: e.target.value })} /></label>
        <label className="text-sm sm:col-span-2">Financiador / fonte <span className="text-gray-400">(opcional)</span><input value={form.financiador} maxLength={150} onChange={(e) => setForm({ ...form, financiador: e.target.value })} /></label>
        <label className="text-sm sm:col-span-2">Conta bancária <span className="text-gray-400">(opcional)</span><select value={form.contaId} onChange={(e) => setForm({ ...form, contaId: e.target.value })}>
          <option value="">Nenhuma</option>{dados.contas.filter((c) => c.ativo || c.id === form.contaId).map((c) => <option key={c.id} value={c.id}>{textoConta(c)}</option>)}</select>
          <span className="mt-1 block text-xs text-gray-500">Cadastre contas na aba de cadastros.</span></label>
        <label className="text-sm">Valor previsto (R$)<input inputMode="decimal" value={form.valorPrevisto} placeholder="Ex.: 10.000,00" onChange={(e) => setForm({ ...form, valorPrevisto: e.target.value })} /></label>
        <span className="hidden sm:block" />
        <label className="text-sm">Início da vigência<input type="date" value={form.inicio} onChange={(e) => setForm({ ...form, inicio: e.target.value })} /></label>
        <label className="text-sm">Fim da vigência<input type="date" value={form.fim} min={form.inicio || undefined} onChange={(e) => setForm({ ...form, fim: e.target.value })} /></label>
      </div>
      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Salvar projeto"}</button>
        <button className="btn btn-secundario" disabled={salvando} onClick={() => setForm(null)}>Cancelar</button></div>
    </Janela>}

    {historico && <HistoricoProjeto projeto={historico} dados={dados} token={token} aoFechar={() => setHistorico(null)} />}
  </section>;
}

function HistoricoProjeto({ projeto, dados, token, aoFechar }: { projeto: ProjetoFin; dados: DadosFin; token: string; aoFechar: () => void }) {
  const [detalhe, setDetalhe] = useState<ProjetoDetalhe | null>(null);
  useEffect(() => {
    let vivo = true;
    finProjetoDetalhe(projeto.id, token).then((d) => { if (vivo) setDetalhe(d); }).catch(() => { if (vivo) setDetalhe(null); });
    return () => { vivo = false; };
  }, [projeto.id, token]);
  const valores = (campo: string, valor: unknown) => {
    if (campo === "conta_id" && typeof valor === "string") { const c = dados.contas.find((x) => x.id === valor); return c ? c.descricao : null; }
    if (campo === "situacao" && typeof valor === "string") return SITUACOES_PROJETO[valor as SituacaoProjeto] ?? null;
    if (campo === "valor_previsto" && valor !== null && valor !== undefined) return moeda(Number(valor));
    return null;
  };
  const situacoes = detalhe?.situacoes ?? [];
  return <HistoricoAlteracoes tabela="fin_projetos" registroId={projeto.id} titulo={`Histórico · ${projeto.nome}`} token={token} aoFechar={aoFechar} rotulos={ROTULOS} valores={valores}
    extra={<div className="mt-4">
      <h3 className="text-sm font-semibold">Mudanças de situação</h3>
      {situacoes.length ? <ul className="mt-2 divide-y divide-[#f0ede8] text-sm">{situacoes.map((s, i) => <li key={i} className="py-2">
        <strong className="font-medium">{SITUACOES_PROJETO[s.de]} → {SITUACOES_PROJETO[s.para]}</strong>
        <span className="text-gray-500"> · {new Date(s.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {s.por ?? "—"}</span>
        <span className="block text-gray-700">Motivo: {s.motivo}</span></li>)}</ul>
        : <p className="mt-1 text-sm text-gray-500">{detalhe ? "Nenhuma mudança de situação." : "Carregando…"}</p>}
      <h3 className="mt-4 text-sm font-semibold">Alterações do cadastro</h3>
    </div>} />;
}
