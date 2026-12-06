"use client";

import { useCallback, useEffect, useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { auditoriaListar, type LinhaAuditoria, type TrilhaAuditoria } from "../../src/supabase";
import { baixarXlsx } from "../../src/exportacao";
import { dataBR, hojeISO } from "../atividades/util";

/** Nome legível das tabelas que têm trilha (020 a 025). */
export const NOME_TABELA: Record<string, string> = {
  perfis_acesso: "Perfis de acesso", fin_contas: "Contas bancárias", fin_centros_custo: "Centros de custo", fin_categorias: "Categorias financeiras",
  fin_projetos: "Projetos", parceiros: "Parceiros", parceiro_contatos: "Contatos de parceiros", parc_epocas: "Épocas de doação",
  pat_bens: "Bens patrimoniais", pat_categorias: "Categorias de bens", pat_localizacoes: "Localizações", cap_campanhas: "Campanhas",
};
const ROTULO_PAPEL: Record<string, string> = { admin: "Coordenação", administrativo: "Administrativo", recepcao: "Recepção", psicologo: "Psicologia", assistente_social: "Serviço social", educador: "Educação" };
const dataHora = (valor: string) => new Date(valor).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function valorTexto(campo: string, valor: unknown): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (campo === "papel" && typeof valor === "string") return ROTULO_PAPEL[valor] ?? valor;
  if (typeof valor === "boolean") return campo === "ativo" ? (valor ? "Ativo" : "Inativo") : valor ? "Sim" : "Não";
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return dataBR(valor);
  return typeof valor === "object" ? JSON.stringify(valor) : String(valor);
}
const camposTexto = (l: LinhaAuditoria) => l.campos_alterados.map((c) => l.acao === "insert"
  ? `${c.campo}: ${valorTexto(c.campo, c.depois)}` : `${c.campo}: ${valorTexto(c.campo, c.antes)} → ${valorTexto(c.campo, c.depois)}`).join("; ");

/** Trilha de alterações (só coordenação): quem concedeu ou alterou perfis e as mudanças nos cadastros de gestão. */
export function TrilhaAlteracoes({ token }: { token: string }) {
  const [tabela, setTabela] = useState("perfis_acesso");
  const [usuarioId, setUsuarioId] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState(hojeISO());
  const [dados, setDados] = useState<TrilhaAuditoria | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true); setErro("");
    try { setDados(await auditoriaListar({ tabela, usuarioId, de, ate }, token)); }
    catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [tabela, usuarioId, de, ate, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const linhas = dados?.linhas ?? [];
  const nomeTabela = (t: string) => NOME_TABELA[t] ?? t;

  async function exportar() {
    setErro("");
    const usuario = dados?.usuarios.find((u) => u.id === usuarioId)?.nome;
    try {
      await baixarXlsx(`trilha-alteracoes-${de || "inicio"}-a-${ate || "hoje"}`, [{
        nome: "Trilha",
        colunas: [
          { titulo: "Data e hora", chave: "quando", largura: 18 }, { titulo: "Cadastro", chave: "tabela_texto", largura: 22 }, { titulo: "Registro", chave: "descricao", largura: 30 },
          { titulo: "Ação", chave: "acao_texto", largura: 12 }, { titulo: "Feito por", chave: "usuario", largura: 24 }, { titulo: "Campos alterados", chave: "campos", largura: 80 },
        ],
        linhas: linhas.map((l) => ({ ...l, quando: dataHora(l.em), tabela_texto: nomeTabela(l.tabela), acao_texto: l.acao === "insert" ? "Cadastro" : "Alteração", usuario: l.usuario ?? "sistema", campos: camposTexto(l) })),
      }], {
        titulo: "Instituto de Ação Social Renascer · Trilha de alterações",
        filtros: [`Cadastro: ${tabela ? nomeTabela(tabela) : "todos"}`, `Feito por: ${usuario ?? "todos"}`, `Período: ${de ? dataBR(de) : "início"} a ${ate ? dataBR(ate) : "hoje"}`],
        aviso: "Uso restrito à coordenação (LGPD).",
      });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  return <section aria-label="Trilha de alterações">
    <p className="mb-4 text-sm text-gray-500">Quem concedeu ou alterou perfis de acesso e as mudanças nos cadastros do financeiro, parceiros, patrimônio e captação. Os registros não podem ser apagados.</p>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-56 text-sm">Cadastro<select value={tabela} onChange={(e) => setTabela(e.target.value)}><option value="">Todos</option>
        {[...new Set([tabela, ...(dados?.tabelas ?? [])].filter(Boolean))].map((t) => <option key={t} value={t}>{nomeTabela(t)}</option>)}</select></label>
      <label className="w-56 text-sm">Feito por<select value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)}><option value="">Todos</option>
        {(dados?.usuarios ?? []).map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}</select></label>
      <label className="w-44 text-sm">De<input type="date" value={de} max={ate || undefined} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-44 text-sm">Até<input type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} /></label>
      <button className="btn btn-secundario ml-auto" disabled={!linhas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
    </div>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {dados && dados.total > linhas.length && <p role="status" className="mt-4 text-sm text-gray-500">Mostrando as {linhas.length} alterações mais recentes de {dados.total}. Use os filtros para ver as demais.</p>}
    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Data e hora</th><th className="p-4">Cadastro</th><th className="p-4">Registro</th><th className="p-4">Feito por</th><th className="p-4">O que mudou</th></tr></thead>
        <tbody>
          {linhas.map((l) => <tr key={l.id} className="border-t border-[#f0ede8] align-top">
            <td className="p-4 whitespace-nowrap">{dataHora(l.em)}</td>
            <td className="p-4">{nomeTabela(l.tabela)}<span className="block text-xs text-gray-500">{l.acao === "insert" ? "Cadastro" : "Alteração"}</span></td>
            <td className="p-4">{l.descricao || "—"}</td>
            <td className="p-4">{l.usuario || "sistema"}</td>
            <td className="p-4"><ul className="space-y-0.5">{l.campos_alterados.map((c) => <li key={c.campo}><span className="text-gray-500">{c.campo}:</span>{" "}
              {l.acao === "update" && <><span className="line-through decoration-gray-400">{valorTexto(c.campo, c.antes)}</span>{" → "}</>}<strong className="font-medium">{valorTexto(c.campo, c.depois)}</strong></li>)}</ul></td>
          </tr>)}
          {carregando && <tr><td colSpan={5} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !linhas.length && <tr><td colSpan={5} className="p-8 text-center text-gray-500">Nenhuma alteração registrada neste filtro.</td></tr>}
        </tbody>
      </table>
    </div>
  </section>;
}
