"use client";

import { useState } from "react";
import { Clock, Pencil, Power, PowerOff } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import {
  TIPOS_LANCAMENTO, salvarCategoriaFin, salvarCentroCusto, salvarContaFin,
  type CategoriaFin, type CentroCusto, type ContaFin, type TipoLancamento,
} from "../../src/supabase";
import { Janela } from "../estoque/comum";
import type { DadosFin } from "./comum";

type FormConta = { id: string | null; banco: string; agencia: string; conta: string; descricao: string; ativo: boolean };
type Historico = { tabela: string; id: string; titulo: string } | null;
const ROTULOS: Record<string, string> = { banco: "Banco", agencia: "Agência", conta: "Conta", descricao: "Descrição", nome: "Nome", tipo: "Tipo", ativo: "Situação" };

/** Contas bancárias, centros de custo e categorias (coordenação e administrativo). */
export function CadastrosFinanceiro({ dados, token, aoMudar }: { dados: DadosFin; token: string; aoMudar: () => Promise<void> }) {
  const { perguntar, confirmar } = useDialogos();
  const [form, setForm] = useState<FormConta | null>(null);
  const [historico, setHistorico] = useState<Historico>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [novoCentro, setNovoCentro] = useState("");
  const [novaCategoria, setNovaCategoria] = useState("");
  const [tipoCategoria, setTipoCategoria] = useState<TipoLancamento>("despesa");

  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    setErro(""); setAviso("");
    try { await acao(); setAviso(mensagem); await aoMudar(); return true; }
    catch (e) { setErro((e as Error).message); return false; }
  }

  async function salvarConta() {
    if (!form) return;
    if (form.banco.trim().length < 2) return setErro("Informe o banco.");
    if (!form.agencia.trim()) return setErro("Informe a agência.");
    if (!form.conta.trim()) return setErro("Informe a conta.");
    if (form.descricao.trim().length < 2) return setErro("Informe a descrição da conta.");
    if (await executar(() => salvarContaFin(form, token), form.id ? "Conta atualizada." : `Conta “${form.descricao.trim()}” cadastrada.`)) setForm(null);
  }

  const renomearCentro = async (c: CentroCusto) => {
    const nome = await perguntar({ titulo: "Renomear centro de custo", mensagem: "O novo nome vale para os lançamentos já existentes.", rotulo: "Nome", valorInicial: c.nome, obrigatorio: true, confirmar: "Salvar" });
    if (nome === null || nome.trim() === c.nome) return;
    await executar(() => salvarCentroCusto(c.id, nome, c.descricao, c.ativo, token), "Nome atualizado.");
  };
  const renomearCategoria = async (c: CategoriaFin) => {
    const nome = await perguntar({ titulo: "Renomear categoria", mensagem: "O novo nome vale para os lançamentos já existentes.", rotulo: "Nome", valorInicial: c.nome, obrigatorio: true, confirmar: "Salvar" });
    if (nome === null || nome.trim() === c.nome) return;
    await executar(() => salvarCategoriaFin(c.id, nome, c.tipo, c.ativo, token), "Nome atualizado.");
  };
  const desativar = async (rotulo: string, nome: string) =>
    confirmar({ titulo: `Desativar ${rotulo}`, mensagem: `“${nome}” deixa de aparecer nos novos lançamentos. O histórico é mantido.`, confirmar: "Desativar", perigo: true });
  const alternarConta = async (c: ContaFin) => {
    if (c.ativo && !(await desativar("conta", c.descricao))) return;
    await executar(() => salvarContaFin({ ...c, ativo: !c.ativo }, token), c.ativo ? "Conta desativada." : "Conta reativada.");
  };
  const alternarCentro = async (c: CentroCusto) => {
    if (c.ativo && !(await desativar("centro de custo", c.nome))) return;
    await executar(() => salvarCentroCusto(c.id, c.nome, c.descricao, !c.ativo, token), c.ativo ? "Desativado." : "Reativado.");
  };
  const alternarCategoria = async (c: CategoriaFin) => {
    if (c.ativo && !(await desativar("categoria", c.nome))) return;
    await executar(() => salvarCategoriaFin(c.id, c.nome, c.tipo, !c.ativo, token), c.ativo ? "Desativada." : "Reativada.");
  };

  const cartao = "rounded-2xl border border-[#eee9e2] bg-white p-5";
  const botaoHistorico = (tabela: string, id: string, titulo: string) => <BotaoIcone rotulo="Histórico" icone={<Clock size={16} />} aoClicar={() => setHistorico({ tabela, id, titulo })} />;
  const valores = (campo: string, valor: unknown) => (campo === "tipo" && typeof valor === "string" ? TIPOS_LANCAMENTO[valor as TipoLancamento] ?? null : null);

  return <section className="space-y-6">
    {erro && !form && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    <p className="rounded-xl bg-[#f3eef9] p-3 text-sm text-[#4b3b73]">As categorias e os centros de custo iniciais são de teste: o Instituto cadastra os definitivos.</p>

    <article className={cartao}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Contas bancárias</h2>
        <button className="btn btn-primario" onClick={() => { setErro(""); setForm({ id: null, banco: "", agencia: "", conta: "", descricao: "", ativo: true }); }}>Nova conta</button></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-gray-500"><tr><th className="py-2">Descrição</th><th className="py-2">Banco</th><th className="py-2">Agência</th><th className="py-2">Conta</th><th className="py-2">Ações</th></tr></thead>
        <tbody>{dados.contas.map((c) => <tr key={c.id} className="border-t border-[#f0ede8]">
          <td className={`py-2.5 font-medium ${c.ativo ? "" : "text-gray-400"}`}>{c.descricao}{!c.ativo && " (desativada)"}</td><td className="py-2.5">{c.banco}</td><td className="py-2.5">{c.agencia}</td><td className="py-2.5">{c.conta}</td>
          <td className="py-1.5"><div className="flex gap-0.5">
            <BotaoIcone rotulo="Editar conta" icone={<Pencil size={16} />} aoClicar={() => { setErro(""); setForm({ id: c.id, banco: c.banco, agencia: c.agencia, conta: c.conta, descricao: c.descricao, ativo: c.ativo }); }} />
            <BotaoIcone rotulo={c.ativo ? "Desativar conta" : "Reativar conta"} icone={c.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={c.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternarConta(c)} />
            {botaoHistorico("fin_contas", c.id, `Histórico · ${c.descricao}`)}
          </div></td></tr>)}
          {!dados.contas.length && <tr><td colSpan={5} className="py-6 text-center text-gray-500">Nenhuma conta cadastrada.</td></tr>}</tbody></table></div>
    </article>

    <div className="grid gap-6 lg:grid-cols-2">
      <article className={cartao}>
        <h2 className="text-lg font-semibold">Centros de custo</h2>
        <div className="mt-3 flex gap-2"><input aria-label="Novo centro de custo" value={novoCentro} maxLength={80} placeholder="Ex.: Cultura" onChange={(e) => setNovoCentro(e.target.value)} />
          <button className="btn btn-secundario" onClick={async () => { if (await executar(() => salvarCentroCusto(null, novoCentro, null, true, token), "Centro de custo criado.")) setNovoCentro(""); }}>Adicionar</button></div>
        <ul className="mt-3 divide-y divide-[#f0ede8] text-sm">{dados.centros.map((c) => <li key={c.id} className="flex items-center justify-between py-2">
          <span className={c.ativo ? "" : "text-gray-400"}>{c.nome}{!c.ativo && " (desativado)"}</span>
          <span className="flex gap-0.5"><BotaoIcone rotulo="Renomear centro de custo" icone={<Pencil size={16} />} aoClicar={() => void renomearCentro(c)} />
            <BotaoIcone rotulo={c.ativo ? "Desativar centro de custo" : "Reativar centro de custo"} icone={c.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={c.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternarCentro(c)} />
            {botaoHistorico("fin_centros_custo", c.id, `Histórico · ${c.nome}`)}</span></li>)}</ul>
      </article>

      <article className={cartao}>
        <h2 className="text-lg font-semibold">Categorias</h2>
        <div className="mt-3 flex flex-wrap gap-2"><input aria-label="Nova categoria" className="min-w-40 flex-1" value={novaCategoria} maxLength={80} placeholder="Ex.: Transporte" onChange={(e) => setNovaCategoria(e.target.value)} />
          <select aria-label="Tipo da categoria" className="w-36" value={tipoCategoria} onChange={(e) => setTipoCategoria(e.target.value as TipoLancamento)}>{Object.entries(TIPOS_LANCAMENTO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
          <button className="btn btn-secundario" onClick={async () => { if (await executar(() => salvarCategoriaFin(null, novaCategoria, tipoCategoria, true, token), "Categoria criada.")) setNovaCategoria(""); }}>Adicionar</button></div>
        {(["receita", "despesa"] as TipoLancamento[]).map((tipo) => <div key={tipo} className="mt-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-500">{tipo === "receita" ? "Receitas" : "Despesas"}</h3>
          <ul className="mt-1 divide-y divide-[#f0ede8] text-sm">{dados.categorias.filter((c) => c.tipo === tipo).map((c) => <li key={c.id} className="flex items-center justify-between py-2">
            <span className={c.ativo ? "" : "text-gray-400"}>{c.nome}{!c.ativo && " (desativada)"}</span>
            <span className="flex gap-0.5"><BotaoIcone rotulo="Renomear categoria" icone={<Pencil size={16} />} aoClicar={() => void renomearCategoria(c)} />
              <BotaoIcone rotulo={c.ativo ? "Desativar categoria" : "Reativar categoria"} icone={c.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={c.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternarCategoria(c)} />
              {botaoHistorico("fin_categorias", c.id, `Histórico · ${c.nome}`)}</span></li>)}</ul>
        </div>)}
      </article>
    </div>

    {form && <Janela titulo={form.id ? "Editar conta" : "Nova conta"} aoFechar={() => setForm(null)}>
      <div className="form-grade mt-5 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Descrição<input value={form.descricao} maxLength={120} placeholder="Ex.: Conta do termo de fomento" onChange={(e) => setForm({ ...form, descricao: e.target.value })} /></label>
        <label className="text-sm sm:col-span-2">Banco<input value={form.banco} maxLength={80} placeholder="Ex.: Banco do Brasil" onChange={(e) => setForm({ ...form, banco: e.target.value })} /></label>
        <label className="text-sm">Agência<input value={form.agencia} maxLength={20} onChange={(e) => setForm({ ...form, agencia: e.target.value })} /></label>
        <label className="text-sm">Conta<input value={form.conta} maxLength={30} onChange={(e) => setForm({ ...form, conta: e.target.value })} /></label>
      </div>
      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-primario" onClick={() => void salvarConta()}>Salvar conta</button><button className="btn btn-secundario" onClick={() => setForm(null)}>Cancelar</button></div>
    </Janela>}

    {historico && <HistoricoAlteracoes tabela={historico.tabela} registroId={historico.id} titulo={historico.titulo} token={token} aoFechar={() => setHistorico(null)} rotulos={ROTULOS} valores={valores} />}
  </section>;
}
