"use client";

import { useState } from "react";
import { Pencil, Power, PowerOff } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import {
  TIPOS_DESTINO, UNIDADES_ESTOQUE, definirAlertaEstoque, salvarCategoriaEstoque, salvarDestinoEstoque, salvarItemEstoque,
  type CategoriaEstoque, type DestinoEstoque, type ItemEstoque,
} from "../../src/supabase";
import { Janela, qtd } from "./comum";

type FormItem = { id: string | null; nome: string; categoriaId: string; unidade: string; perecivel: boolean; minimo: string; ativo: boolean };

/** Itens, categorias, destinos e prazo do alerta de validade (coordenação e administrativo). */
export function CadastrosEstoque({ categorias, destinos, itens, diasAlerta, token, aoMudar }: {
  categorias: CategoriaEstoque[]; destinos: DestinoEstoque[]; itens: ItemEstoque[]; diasAlerta: number; token: string; aoMudar: () => Promise<void>;
}) {
  const { perguntar, confirmar } = useDialogos();
  const [form, setForm] = useState<FormItem | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [novaCategoria, setNovaCategoria] = useState("");
  const [novoDestino, setNovoDestino] = useState("");
  const [tipoDestino, setTipoDestino] = useState("outro");
  const [dias, setDias] = useState(String(diasAlerta));

  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    setErro(""); setAviso("");
    try { await acao(); setAviso(mensagem); await aoMudar(); return true; }
    catch (e) { setErro((e as Error).message); return false; }
  }

  async function salvarItem() {
    if (!form) return;
    if (form.nome.trim().length < 2) return setErro("Informe o nome do item.");
    if (!form.categoriaId) return setErro("Escolha a categoria.");
    const minimo = form.minimo.trim() ? Number(form.minimo.replace(",", ".")) : null;
    if (minimo !== null && !(minimo >= 0)) return setErro("Estoque mínimo inválido.");
    const feito = await executar(() => salvarItemEstoque({ ...form, minimo }, token), form.id ? "Item atualizado." : `Item “${form.nome.trim()}” cadastrado.`);
    if (feito) setForm(null);
  }

  const renomear = async (tipo: "categoria" | "destino", alvo: CategoriaEstoque | DestinoEstoque) => {
    const nome = await perguntar({ titulo: `Renomear ${tipo}`, mensagem: "O novo nome vale para os registros já existentes.", rotulo: "Nome", valorInicial: alvo.nome, obrigatorio: true, confirmar: "Salvar" });
    if (nome === null || nome.trim() === alvo.nome) return;
    await executar(() => tipo === "categoria" ? salvarCategoriaEstoque(alvo.id, nome, alvo.ativo, token) : salvarDestinoEstoque(alvo.id, nome, (alvo as DestinoEstoque).tipo, alvo.ativo, token), "Nome atualizado.");
  };
  const alternar = async (tipo: "categoria" | "destino", alvo: CategoriaEstoque | DestinoEstoque) => {
    if (alvo.ativo && !(await confirmar({ titulo: `Desativar ${tipo}`, mensagem: `“${alvo.nome}” deixa de aparecer nas novas movimentações. O histórico é mantido.`, confirmar: "Desativar", perigo: true }))) return;
    await executar(() => tipo === "categoria" ? salvarCategoriaEstoque(alvo.id, alvo.nome, !alvo.ativo, token) : salvarDestinoEstoque(alvo.id, alvo.nome, (alvo as DestinoEstoque).tipo, !alvo.ativo, token), alvo.ativo ? "Desativado." : "Reativado.");
  };

  const cartao = "rounded-2xl border border-[#eee9e2] bg-white p-5";
  return <section className="space-y-6">
    {erro && !form && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    <p className="rounded-xl bg-[#f3eef9] p-3 text-sm text-[#4b3b73]">Os itens, categorias e destinos iniciais são de teste: o Instituto cadastra os definitivos.</p>

    <article className={cartao}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">Itens</h2>
        <button className="btn btn-primario" disabled={!categorias.some((c) => c.ativo)} onClick={() => { setErro(""); setForm({ id: null, nome: "", categoriaId: "", unidade: "unidade", perecivel: false, minimo: "", ativo: true }); }}>Novo item</button></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
        <thead className="text-xs text-gray-500"><tr><th className="py-2">Item</th><th className="py-2">Categoria</th><th className="py-2">Unidade</th><th className="py-2">Validade</th><th className="py-2">Mínimo</th><th className="py-2">Ações</th></tr></thead>
        <tbody>{itens.map((i) => <tr key={i.id} className="border-t border-[#f0ede8]">
          <td className={`py-2.5 font-medium ${i.ativo ? "" : "text-gray-400"}`}>{i.nome}{!i.ativo && " (desativado)"}</td><td className="py-2.5">{i.categoria}</td><td className="py-2.5">{i.unidade}</td>
          <td className="py-2.5">{i.perecivel ? "Controla" : "—"}</td><td className="py-2.5">{i.estoque_minimo === null ? "—" : qtd(i.estoque_minimo)}</td>
          <td className="py-1.5"><div className="flex gap-0.5">
            <BotaoIcone rotulo="Editar item" icone={<Pencil size={16} />} aoClicar={() => { setErro(""); setForm({ id: i.id, nome: i.nome, categoriaId: i.categoria_id, unidade: i.unidade, perecivel: i.perecivel, minimo: i.estoque_minimo === null ? "" : String(i.estoque_minimo), ativo: i.ativo }); }} />
            <BotaoIcone rotulo={i.ativo ? "Desativar item" : "Reativar item"} icone={i.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={i.ativo ? "perigo" : "sucesso"}
              aoClicar={() => void executar(() => salvarItemEstoque({ id: i.id, nome: i.nome, categoriaId: i.categoria_id, unidade: i.unidade, perecivel: i.perecivel, minimo: i.estoque_minimo, ativo: !i.ativo }, token), i.ativo ? "Item desativado." : "Item reativado.")} />
          </div></td></tr>)}
          {!itens.length && <tr><td colSpan={6} className="py-6 text-center text-gray-500">Nenhum item cadastrado.</td></tr>}</tbody></table></div>
    </article>

    <div className="grid gap-6 lg:grid-cols-2">
      <article className={cartao}>
        <h2 className="text-lg font-semibold">Categorias</h2>
        <div className="mt-3 flex gap-2"><input aria-label="Nova categoria" value={novaCategoria} placeholder="Ex.: Material escolar" onChange={(e) => setNovaCategoria(e.target.value)} />
          <button className="btn btn-secundario" onClick={async () => { if (await executar(() => salvarCategoriaEstoque(null, novaCategoria, true, token), "Categoria criada.")) setNovaCategoria(""); }}>Adicionar</button></div>
        <ul className="mt-3 divide-y divide-[#f0ede8] text-sm">{categorias.map((c) => <li key={c.id} className="flex items-center justify-between py-2">
          <span className={c.ativo ? "" : "text-gray-400"}>{c.nome}{!c.ativo && " (desativada)"}</span>
          <span className="flex gap-0.5"><BotaoIcone rotulo="Renomear categoria" icone={<Pencil size={16} />} aoClicar={() => void renomear("categoria", c)} />
            <BotaoIcone rotulo={c.ativo ? "Desativar categoria" : "Reativar categoria"} icone={c.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={c.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternar("categoria", c)} /></span></li>)}</ul>
      </article>

      <article className={cartao}>
        <h2 className="text-lg font-semibold">Destinos de saída</h2>
        <div className="mt-3 flex flex-wrap gap-2"><input aria-label="Novo destino" className="min-w-40 flex-1" value={novoDestino} placeholder="Ex.: Feira solidária" onChange={(e) => setNovoDestino(e.target.value)} />
          <select aria-label="Tipo do destino" className="w-44" value={tipoDestino} onChange={(e) => setTipoDestino(e.target.value)}>{Object.entries(TIPOS_DESTINO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
          <button className="btn btn-secundario" onClick={async () => { if (await executar(() => salvarDestinoEstoque(null, novoDestino, tipoDestino, true, token), "Destino criado.")) setNovoDestino(""); }}>Adicionar</button></div>
        <ul className="mt-3 divide-y divide-[#f0ede8] text-sm">{destinos.map((d) => <li key={d.id} className="flex items-center justify-between py-2">
          <span className={d.ativo ? "" : "text-gray-400"}>{d.nome} <span className="text-xs text-gray-500">· {TIPOS_DESTINO[d.tipo]}</span>{!d.ativo && " (desativado)"}</span>
          <span className="flex gap-0.5"><BotaoIcone rotulo="Renomear destino" icone={<Pencil size={16} />} aoClicar={() => void renomear("destino", d)} />
            <BotaoIcone rotulo={d.ativo ? "Desativar destino" : "Reativar destino"} icone={d.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={d.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternar("destino", d)} /></span></li>)}</ul>
        <p className="mt-3 text-xs text-gray-500">O tipo define as regras: “Doação a família” permite indicar a pessoa, “Bazar / venda” o valor e “Descarte” exige motivo.</p>
      </article>
    </div>

    <article className={cartao}>
      <h2 className="text-lg font-semibold">Alerta de validade</h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="w-56 text-sm">Avisar com antecedência de (dias)<input type="number" min={1} max={365} value={dias} onChange={(e) => setDias(e.target.value)} /></label>
        <button className="btn btn-secundario" onClick={() => void executar(() => definirAlertaEstoque(Number(dias), token), "Prazo do alerta atualizado.")}>Salvar</button>
      </div>
    </article>

    {form && <Janela titulo={form.id ? "Editar item" : "Novo item"} aoFechar={() => setForm(null)}>
      <div className="form-grade mt-5 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">Nome<input value={form.nome} maxLength={120} placeholder="Ex.: Arroz 5 kg" onChange={(e) => setForm({ ...form, nome: e.target.value })} /></label>
        <label className="text-sm">Categoria<select value={form.categoriaId} onChange={(e) => setForm({ ...form, categoriaId: e.target.value })}><option value="">Selecione</option>
          {categorias.filter((c) => c.ativo || c.id === form.categoriaId).map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <label className="text-sm">Unidade<select value={form.unidade} onChange={(e) => setForm({ ...form, unidade: e.target.value })}>{UNIDADES_ESTOQUE.map((u) => <option key={u}>{u}</option>)}</select></label>
        <label className="text-sm">Estoque mínimo <span className="text-gray-400">(opcional)</span><input inputMode="decimal" value={form.minimo} onChange={(e) => setForm({ ...form, minimo: e.target.value })} /></label>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={form.perecivel} onChange={(e) => setForm({ ...form, perecivel: e.target.checked })} />Perecível (controla validade)</label>
      </div>
      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
      <div className="form-acoes"><button className="btn btn-primario" onClick={() => void salvarItem()}>Salvar item</button><button className="btn btn-secundario" onClick={() => setForm(null)}>Cancelar</button></div>
    </Janela>}
  </section>;
}
