"use client";

import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Power, PowerOff } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { listarCatalogoGestao, salvarItemCatalogo, type ItemCatalogo, type TipoCatalogo } from "../../src/supabase";

const TEXTOS: Record<TipoCatalogo, { titulo: string; descricao: string; exemplo: string; coluna: string; singular: string; criada: string }> = {
  atividades: { titulo: "Nova atividade", exemplo: "Ex.: Oficina de Teatro", coluna: "Pessoas interessadas", singular: "atividade", criada: "criada",
    descricao: "As atividades aparecem no formulário de cadastro (interesse da pessoa) e na criação de turmas. Nada é apagado: atividades antigas são desativadas." },
  programas: { titulo: "Novo programa ou projeto", exemplo: "Ex.: Projeto Horta Comunitária", coluna: "Pessoas vinculadas", singular: "programa", criada: "criado",
    descricao: "Os programas e projetos aparecem no formulário de cadastro. Nada é apagado: itens antigos são desativados e continuam no histórico das pessoas." },
  beneficios: { titulo: "Novo benefício", exemplo: "Ex.: Tarifa Social de Energia", coluna: "Pessoas que recebem", singular: "benefício", criada: "criado",
    descricao: "Os benefícios aparecem no formulário de cadastro. A opção “Outro benefício” é fixa e não pode ser alterada. Nada é apagado: itens antigos são desativados." },
};

/** Catálogo de atividades: alimenta o formulário de cadastro e a criação de turmas. */
export function Catalogo({ tipo, token, aoMudar }: { tipo: TipoCatalogo; token: string; aoMudar: () => void }) {
  const txt = TEXTOS[tipo];
  const { confirmar, perguntar } = useDialogos();
  const [itens, setItens] = useState<ItemCatalogo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [nome, setNome] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    try { setItens(await listarCatalogoGestao(tipo, token)); }
    catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [tipo, token]);
  useEffect(() => { setErro(""); setAviso(""); setNome(""); void carregar(); }, [carregar]);

  async function executar(acao: () => Promise<unknown>, mensagem: string) {
    setOcupado(true); setErro(""); setAviso("");
    try { await acao(); setAviso(mensagem); await carregar(); aoMudar(); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  const adicionar = async () => {
    const limpo = nome.trim();
    if (limpo.length < 2) { setErro("Informe o nome."); return; }
    await executar(() => salvarItemCatalogo(tipo, null, limpo, true, token), `“${limpo}” ${txt.criada}.`);
    setNome("");
  };

  const renomear = async (a: ItemCatalogo) => {
    const novo = await perguntar({ titulo: `Renomear ${txt.singular}`, mensagem: "O novo nome vale para tudo o que já usa este item.", rotulo: "Nome", valorInicial: a.nome, obrigatorio: true, confirmar: "Salvar" });
    if (novo === null || novo.trim() === a.nome) return;
    await executar(() => salvarItemCatalogo(tipo, a.id, novo, a.ativo, token), "Nome atualizado.");
  };

  const alternar = async (a: ItemCatalogo) => {
    const desativar = a.ativo;
    const ok = await confirmar({
      titulo: desativar ? `Desativar ${txt.singular}` : `Reativar ${txt.singular}`,
      mensagem: desativar
        ? `“${a.nome}” deixa de ser oferecido no cadastro${tipo === "atividades" ? " e em novas turmas" : ""}. O que já usa este item e o histórico são mantidos.`
        : `“${a.nome}” volta a ser oferecido no cadastro${tipo === "atividades" ? " e em novas turmas" : ""}.`,
      confirmar: desativar ? "Desativar" : "Reativar", perigo: desativar,
    });
    if (ok) await executar(() => salvarItemCatalogo(tipo, a.id, a.nome, !a.ativo, token), desativar ? "Item desativado." : "Item reativado.");
  };

  return <section>
    <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
      <h2 className="text-lg font-semibold">{txt.titulo}</h2>
      <p className="mt-1 text-sm text-gray-500">{txt.descricao}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="min-w-64 flex-1 text-sm">Nome<input value={nome} maxLength={120} placeholder={txt.exemplo} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void adicionar(); }} /></label>
        <button className="btn btn-primario" disabled={ocupado} onClick={() => void adicionar()}><Plus size={16} />Adicionar</button>
      </div>
    </article>

    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <div className="mt-5 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Nome</th><th className="p-4">Situação</th>{tipo === "atividades" && <th className="p-4">Turmas</th>}<th className="p-4">{txt.coluna}</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {itens.map((a) => <tr key={a.id} className="border-t border-[#f0ede8]">
            <td className={`p-4 font-medium ${a.ativo ? "" : "text-gray-400"}`}>{a.nome}{a.nome === "Outro benefício" && <span className="ml-2 text-xs font-normal text-gray-400">fixo</span>}</td>
            <td className="p-4"><span className={`rounded-full px-2 py-0.5 text-xs ${a.ativo ? "bg-[#e5f4e4] text-[#2b6038]" : "bg-[#efedf3] text-[#5b5470]"}`}>{a.ativo ? "Ativa" : "Desativada"}</span></td>
            {tipo === "atividades" && <td className="p-4">{a.turmas}</td>}
            <td className="p-4">{a.interessados}</td>
            <td className="p-3">{a.nome === "Outro benefício" ? <span className="px-2 text-xs text-gray-400">—</span> : <div className="flex items-center gap-0.5">
              <BotaoIcone rotulo="Renomear" icone={<Pencil size={16} />} desabilitado={ocupado} aoClicar={() => void renomear(a)} />
              <BotaoIcone rotulo={a.ativo ? "Desativar" : "Reativar"} icone={a.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={a.ativo ? "perigo" : "sucesso"} desabilitado={ocupado} aoClicar={() => void alternar(a)} />
            </div>}</td>
          </tr>)}
          {carregando && <tr><td colSpan={5} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !itens.length && <tr><td colSpan={5} className="p-8 text-center text-gray-500">Nada cadastrado ainda. Adicione o primeiro item acima.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
