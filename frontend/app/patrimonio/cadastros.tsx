"use client";

import { useState } from "react";
import { Clock, FileText, Pencil, Power, PowerOff } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import { salvarCategoriaBem, salvarLocalBem, type CategoriaBem, type LocalBem } from "../../src/supabase";
import type { DadosPat } from "./comum";

type Historico = { tabela: string; id: string; titulo: string } | null;
const ROTULOS: Record<string, string> = { nome: "Nome", descricao: "Descrição", ativo: "Situação" };

/** Categorias de bens e localizações (coordenação e administrativo). */
export function CadastrosPatrimonio({ dados, token, aoMudar }: { dados: DadosPat; token: string; aoMudar: () => Promise<void> }) {
  const { perguntar, confirmar } = useDialogos();
  const [historico, setHistorico] = useState<Historico>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [novaCategoria, setNovaCategoria] = useState("");
  const [novoLocal, setNovoLocal] = useState("");
  const [descricaoLocal, setDescricaoLocal] = useState("");

  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    setErro(""); setAviso("");
    try { await acao(); setAviso(mensagem); await aoMudar(); return true; }
    catch (e) { setErro((e as Error).message); return false; }
  }

  async function adicionarCategoria() {
    if (novaCategoria.trim().length < 2) { setAviso(""); return setErro("Informe o nome da categoria."); }
    if (await executar(() => salvarCategoriaBem(null, novaCategoria, true, token), `Categoria “${novaCategoria.trim()}” criada.`)) setNovaCategoria("");
  }
  async function adicionarLocal() {
    if (novoLocal.trim().length < 2) { setAviso(""); return setErro("Informe o nome do local."); }
    if (await executar(() => salvarLocalBem(null, novoLocal, descricaoLocal || null, true, token), `Local “${novoLocal.trim()}” criado.`)) { setNovoLocal(""); setDescricaoLocal(""); }
  }

  const renomear = async (rotulo: string, atual: string) =>
    perguntar({ titulo: `Renomear ${rotulo}`, mensagem: "O novo nome vale para os bens já cadastrados.", rotulo: "Nome", valorInicial: atual, obrigatorio: true, confirmar: "Salvar" });
  const desativar = async (rotulo: string, nome: string) =>
    confirmar({ titulo: `Desativar ${rotulo}`, mensagem: `“${nome}” deixa de aparecer nos novos cadastros e movimentações. Os bens e o histórico são mantidos.`, confirmar: "Desativar", perigo: true });

  const renomearCategoria = async (c: CategoriaBem) => {
    const nome = await renomear("categoria", c.nome);
    if (nome === null || nome.trim() === c.nome) return;
    await executar(() => salvarCategoriaBem(c.id, nome, c.ativo, token), "Nome atualizado.");
  };
  const alternarCategoria = async (c: CategoriaBem) => {
    if (c.ativo && !(await desativar("categoria", c.nome))) return;
    await executar(() => salvarCategoriaBem(c.id, c.nome, !c.ativo, token), c.ativo ? "Categoria desativada." : "Categoria reativada.");
  };
  const renomearLocal = async (l: LocalBem) => {
    const nome = await renomear("local", l.nome);
    if (nome === null || nome.trim() === l.nome) return;
    await executar(() => salvarLocalBem(l.id, nome, l.descricao, l.ativo, token), "Nome atualizado.");
  };
  const descreverLocal = async (l: LocalBem) => {
    const descricao = await perguntar({ titulo: `Descrição · ${l.nome}`, mensagem: "Ex.: andar, prédio ou quem cuida do local. Deixe em branco para apagar.", rotulo: "Descrição", valorInicial: l.descricao ?? "", confirmar: "Salvar" });
    if (descricao === null || descricao.trim() === (l.descricao ?? "")) return;
    await executar(() => salvarLocalBem(l.id, l.nome, descricao || null, l.ativo, token), "Descrição atualizada.");
  };
  const alternarLocal = async (l: LocalBem) => {
    if (l.ativo && !(await desativar("local", l.nome))) return;
    await executar(() => salvarLocalBem(l.id, l.nome, l.descricao, !l.ativo, token), l.ativo ? "Local desativado." : "Local reativado.");
  };

  const cartao = "rounded-2xl border border-[#eee9e2] bg-white p-5";
  const botaoHistorico = (tabela: string, id: string, titulo: string) => <BotaoIcone rotulo="Histórico de alterações" icone={<Clock size={16} />} aoClicar={() => setHistorico({ tabela, id, titulo })} />;

  return <section className="space-y-6">
    {erro && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    <p className="rounded-xl bg-[#f3eef9] p-3 text-sm text-[#4b3b73]">As categorias e os locais iniciais são de teste: o Instituto cadastra os definitivos.</p>

    <div className="grid gap-6 lg:grid-cols-2">
      <article className={cartao}>
        <h2 className="text-lg font-semibold">Categorias de bens</h2>
        <div className="mt-3 flex gap-2"><input aria-label="Nova categoria" value={novaCategoria} maxLength={80} placeholder="Ex.: Brinquedos" onChange={(e) => setNovaCategoria(e.target.value)} />
          <button className="btn btn-secundario" onClick={() => void adicionarCategoria()}>Adicionar</button></div>
        <ul className="mt-3 divide-y divide-[#f0ede8] text-sm">{dados.categorias.map((c) => <li key={c.id} className="flex items-center justify-between py-2">
          <span className={c.ativo ? "" : "text-gray-400"}>{c.nome}{!c.ativo && " (desativada)"}</span>
          <span className="flex gap-0.5"><BotaoIcone rotulo="Renomear categoria" icone={<Pencil size={16} />} aoClicar={() => void renomearCategoria(c)} />
            <BotaoIcone rotulo={c.ativo ? "Desativar categoria" : "Reativar categoria"} icone={c.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={c.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternarCategoria(c)} />
            {botaoHistorico("pat_categorias", c.id, `Histórico · ${c.nome}`)}</span></li>)}
          {!dados.categorias.length && <li className="py-4 text-center text-gray-500">Nenhuma categoria cadastrada.</li>}</ul>
      </article>

      <article className={cartao}>
        <h2 className="text-lg font-semibold">Localizações</h2>
        <div className="mt-3 flex flex-wrap gap-2"><input aria-label="Novo local" className="min-w-36 flex-1" value={novoLocal} maxLength={80} placeholder="Ex.: Sala 2" onChange={(e) => setNovoLocal(e.target.value)} />
          <input aria-label="Descrição do novo local" className="min-w-36 flex-1" value={descricaoLocal} maxLength={200} placeholder="Descrição (opcional)" onChange={(e) => setDescricaoLocal(e.target.value)} />
          <button className="btn btn-secundario" onClick={() => void adicionarLocal()}>Adicionar</button></div>
        <ul className="mt-3 divide-y divide-[#f0ede8] text-sm">{dados.locais.map((l) => <li key={l.id} className="flex items-center justify-between gap-2 py-2">
          <span className={l.ativo ? "" : "text-gray-400"}>{l.nome}{!l.ativo && " (desativado)"}{l.descricao && <span className="block text-xs text-gray-500">{l.descricao}</span>}</span>
          <span className="flex gap-0.5"><BotaoIcone rotulo="Renomear local" icone={<Pencil size={16} />} aoClicar={() => void renomearLocal(l)} />
            <BotaoIcone rotulo="Editar descrição" icone={<FileText size={16} />} aoClicar={() => void descreverLocal(l)} />
            <BotaoIcone rotulo={l.ativo ? "Desativar local" : "Reativar local"} icone={l.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={l.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternarLocal(l)} />
            {botaoHistorico("pat_localizacoes", l.id, `Histórico · ${l.nome}`)}</span></li>)}
          {!dados.locais.length && <li className="py-4 text-center text-gray-500">Nenhum local cadastrado.</li>}</ul>
      </article>
    </div>

    {historico && <HistoricoAlteracoes tabela={historico.tabela} registroId={historico.id} titulo={historico.titulo} token={token} aoFechar={() => setHistorico(null)} rotulos={ROTULOS} />}
  </section>;
}
