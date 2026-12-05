"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, FileSpreadsheet } from "lucide-react";
import { BotaoIcone } from "./botao-icone";
import { listarContatosCadastro, type ContatoCadastro } from "../src/supabase";
import { AVISO_LGPD, baixarXlsx } from "../src/exportacao";

const POR_PAGINA = 20;
const dataBR = (valor?: string) => (valor ? new Date(`${valor.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "—");
const idade = (nascimento?: string) => {
  if (!nascimento) return null;
  const n = new Date(`${nascimento.slice(0, 10)}T12:00:00`), hoje = new Date();
  let anos = hoje.getFullYear() - n.getFullYear();
  if (hoje.getMonth() < n.getMonth() || (hoje.getMonth() === n.getMonth() && hoje.getDate() < n.getDate())) anos--;
  return anos;
};

function enderecoDe(c: ContatoCadastro) {
  const rua = [c.logradouro || c.endereco, c.numero].filter(Boolean).join(", ");
  return [rua, c.complemento, c.bairro, [c.municipio, c.estado].filter(Boolean).join("/"), c.cep ? `CEP ${c.cep}` : ""].filter(Boolean).join(" · ") || "—";
}

/** Coordenação e administrativo: só identificação, contato e endereço (decisão do Instituto). */
export function ContatosCadastro({ token }: { token: string }) {
  const [busca, setBusca] = useState("");
  const [termo, setTermo] = useState("");
  const [status, setStatus] = useState<"ativo" | "inativo" | "todos">("ativo");
  const [pagina, setPagina] = useState(1);
  const [itens, setItens] = useState<ContatoCadastro[]>([]);
  const [total, setTotal] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aberto, setAberto] = useState<ContatoCadastro | null>(null);
  const [exportando, setExportando] = useState(false);

  useEffect(() => { const espera = setTimeout(() => { setTermo(busca.trim()); setPagina(1); }, 300); return () => clearTimeout(espera); }, [busca]);
  useEffect(() => {
    let cancelado = false;
    setCarregando(true); setErro("");
    listarContatosCadastro(termo, status, POR_PAGINA, (pagina - 1) * POR_PAGINA, token)
      .then((r) => { if (!cancelado) { setItens(r.itens); setTotal(r.total); } })
      .catch((e: Error) => { if (!cancelado) setErro(e.message); })
      .finally(() => { if (!cancelado) setCarregando(false); });
    return () => { cancelado = true; };
  }, [termo, status, pagina, token]);

  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));

  /** Só contatos (minimização): nome, telefones, e-mail, responsáveis, bairro e município. Sem nascimento nem endereço completo. */
  async function exportar() {
    setExportando(true); setErro("");
    try {
      const todos: ContatoCadastro[] = [];
      for (let offset = 0; ; offset += 100) {
        const r = await listarContatosCadastro(termo, status, 100, offset, token);
        todos.push(...r.itens);
        if (r.itens.length < 100 || todos.length >= r.total) break;
      }
      await baixarXlsx("contatos-cadastros-renascer", [{
        nome: "Contatos",
        colunas: [
          { titulo: "Nome", chave: "nome", largura: 36 }, { titulo: "Situação", chave: "situacao" }, { titulo: "Telefone", chave: "telefone", largura: 16 }, { titulo: "WhatsApp", chave: "zap" },
          { titulo: "Telefone da família", chave: "telefone_familia", largura: 16 }, { titulo: "E-mail", chave: "email", largura: 28 },
          { titulo: "Responsáveis", chave: "responsaveis_texto", largura: 50 }, { titulo: "Bairro", chave: "bairro", largura: 20 }, { titulo: "Município", chave: "municipio", largura: 18 },
        ],
        linhas: todos.map((c) => ({ ...c, situacao: c.status === "inativo" ? "Inativo" : "Ativo", zap: c.whatsapp ? "Sim" : "",
          responsaveis_texto: c.responsaveis.map((r) => [r.parentesco, r.nome, r.telefone].filter(Boolean).join(": ")).join("; ") })),
      }], { titulo: "Instituto de Ação Social Renascer · Contatos dos cadastros", filtros: [`Situação: ${status === "ativo" ? "ativos" : status === "inativo" ? "inativos" : "todos"}`, ...(termo ? [`Busca: ${termo}`] : [])], aviso: AVISO_LGPD });
    } catch (e) { setErro(`Não foi possível exportar: ${(e as Error).message}`); }
    finally { setExportando(false); }
  }

  return <section className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    <header className="mb-8 border-b border-[#e8e3dc] pb-5">
      <h1 className="text-3xl font-semibold">Cadastros</h1>
      <p className="mt-2 text-sm text-gray-500">Contato e endereço das pessoas atendidas. As demais informações do cadastro ficam com a recepção e a equipe técnica.</p>
    </header>
    {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}

    <div className="mb-4 flex flex-wrap items-end gap-3">
      <label className="min-w-64 flex-1 text-sm">Buscar pelo nome<input value={busca} placeholder="Digite o nome" onChange={(e) => setBusca(e.target.value)} /></label>
      <label className="w-48 text-sm">Situação<select value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPagina(1); }}>
        <option value="ativo">Ativos</option><option value="inativo">Inativos</option><option value="todos">Todos</option></select></label>
      <button className="btn btn-secundario" disabled={!total || exportando} onClick={() => void exportar()}><FileSpreadsheet size={15} />{exportando ? "Exportando…" : "Exportar contatos"}</button>
    </div>

    <div className="overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Nome</th><th className="p-4">Telefone</th><th className="p-4">Endereço</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {itens.map((c) => <tr key={c.id} className="border-t border-[#f0ede8]">
            <td className="p-4"><span className="font-medium">{c.nome}</span><span className="block text-xs text-gray-500">{idade(c.data_nascimento) ?? "—"} anos{c.status === "inativo" ? " · inativo" : ""}</span></td>
            <td className="p-4">{c.telefone || c.telefone_familia || "—"}{c.whatsapp ? <span className="block text-xs text-gray-500">WhatsApp</span> : null}</td>
            <td className="p-4 text-gray-700">{enderecoDe(c)}</td>
            <td className="p-3"><BotaoIcone rotulo="Ver contatos" icone={<Eye size={16} />} aoClicar={() => setAberto(c)} /></td>
          </tr>)}
          {carregando && <tr><td colSpan={4} className="p-10 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !itens.length && <tr><td colSpan={4} className="p-10 text-center text-gray-500">Nenhum cadastro encontrado.</td></tr>}
        </tbody>
      </table>
    </div>

    <div className="mt-4 flex items-center justify-between text-sm text-gray-600">
      <span>{total} {total === 1 ? "cadastro" : "cadastros"}</span>
      <div className="flex items-center gap-2">
        <BotaoIcone rotulo="Página anterior" icone={<ChevronLeft size={16} />} desabilitado={pagina <= 1} aoClicar={() => setPagina((p) => p - 1)} />
        <span>Página {pagina} de {paginas}</span>
        <BotaoIcone rotulo="Próxima página" icone={<ChevronRight size={16} />} desabilitado={pagina >= paginas} aoClicar={() => setPagina((p) => p + 1)} />
      </div>
    </div>

    {aberto && <div role="dialog" aria-modal="true" aria-label={`Contatos de ${aberto.nome}`} className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onClick={() => setAberto(null)}>
      <article className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-xl font-semibold">{aberto.nome}</h2>
        <p className="mt-1 text-sm text-gray-500">Nascimento: {dataBR(aberto.data_nascimento)}{aberto.status === "inativo" ? " · cadastro inativo" : ""}</p>
        <dl className="mt-5 space-y-3 text-sm">
          {([
            ["Telefone", [aberto.telefone, aberto.whatsapp ? "(WhatsApp)" : ""].filter(Boolean).join(" ")],
            ["Telefone da família", aberto.telefone_familia],
            ["E-mail", aberto.email],
            ["Endereço", enderecoDe(aberto)],
            ["Ponto de referência", aberto.ponto_referencia],
            ["Contato de emergência", [aberto.contato_emergencia_nome, aberto.contato_emergencia_telefone].filter(Boolean).join(" · ")],
            ["Outro contato", [aberto.contato_adicional_nome, aberto.contato_adicional_vinculo, aberto.contato_adicional_telefone].filter(Boolean).join(" · ")],
            ...aberto.responsaveis.map((r) => [r.parentesco || "Responsável", [r.nome, r.telefone].filter(Boolean).join(" · ")] as [string, string]),
          ] as [string, string | undefined][]).filter(([, v]) => v).map(([rotulo, valor]) => <div key={rotulo + valor}><dt className="text-xs text-gray-500">{rotulo}</dt><dd>{valor}</dd></div>)}
        </dl>
        <div className="form-acoes"><button className="btn btn-secundario" onClick={() => setAberto(null)}>Fechar</button></div>
      </article>
    </div>}
  </div></section>;
}
