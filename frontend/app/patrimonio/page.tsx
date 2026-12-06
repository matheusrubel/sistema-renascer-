"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "../auth-panel";
import { PAPEIS_PATRIMONIO, listarCategoriasBem, listarLocaisBem, listarProjetosFin, obterSessao } from "../../src/supabase";
import type { DadosPat } from "./comum";
import { Bens } from "./bens";
import { Conferencia } from "./conferencia";
import { RelatoriosPatrimonio } from "./relatorios";
import { CadastrosPatrimonio } from "./cadastros";

type Aba = "bens" | "conferencia" | "relatorios" | "cadastros";
const ABAS: [Aba, string][] = [["bens", "Bens"], ["conferencia", "Conferência"], ["relatorios", "Relatórios"], ["cadastros", "Categorias e locais"]];

export default function PatrimonioPage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [aba, setAba] = useState<Aba>("bens");
  const [dados, setDados] = useState<DadosPat>({ categorias: [], locais: [], projetos: [] });
  const [erro, setErro] = useState("");

  const token: string = sessao?.access_token;
  const papel: string = sessao?.perfil?.papel || "";
  const permitido = PAPEIS_PATRIMONIO.includes(papel);

  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [categorias, locais, projetos] = await Promise.all([
        listarCategoriasBem(token), listarLocaisBem(token), listarProjetosFin(token).catch(() => []),
      ]);
      setDados({ categorias, locais, projetos });
    } catch (e) { setErro((e as Error).message); }
  }, [token]);
  useEffect(() => { if (token && permitido) void carregar(); }, [token, permitido, carregar]);

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;
  if (!permitido) return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-semibold">Patrimônio</h1>
    <p role="alert" className="mt-6 rounded-xl bg-white p-6 text-sm text-gray-600">Seu perfil não acessa o patrimônio.</p></div></div>;

  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    <header className="mb-6 border-b border-[#e8e3dc] pb-5">
      <h1 className="text-3xl font-semibold">Patrimônio</h1>
      <p className="mt-2 text-sm text-gray-500">Inventário dos bens do Instituto: cadastro com número de patrimônio, localização, situação, transferências, baixas, conferência por local e relatórios.</p>
    </header>
    {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
    <div role="tablist" className="mb-5 flex flex-wrap gap-1 border-b border-[#e8e3dc]">
      {ABAS.map(([id, rotulo]) => <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
        className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${aba === id ? "border-[#332652] text-[#332652]" : "border-transparent text-gray-500 hover:text-[#332652]"}`}>{rotulo}</button>)}
    </div>
    {aba === "bens" && <Bens dados={dados} token={token} />}
    {aba === "conferencia" && <Conferencia dados={dados} token={token} />}
    {aba === "relatorios" && <RelatoriosPatrimonio dados={dados} token={token} />}
    {aba === "cadastros" && <CadastrosPatrimonio dados={dados} token={token} aoMudar={carregar} />}
  </div></div>;
}
