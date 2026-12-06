"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "../auth-panel";
import {
  PAPEIS_FINANCEIRO, finPainel, listarCategoriasFin, listarCentrosCusto, listarContasFin, listarProjetosFin, obterSessao,
} from "../../src/supabase";
import type { DadosFin } from "./comum";
import { Painel } from "./painel";
import { Lancamentos } from "./lancamentos";
import { Projetos } from "./projetos";
import { Relatorios, type FiltroRelatorio } from "./relatorios";
import { CadastrosFinanceiro } from "./cadastros";

type Aba = "painel" | "lancamentos" | "projetos" | "relatorios" | "cadastros";
const ABAS: [Aba, string][] = [["painel", "Painel"], ["lancamentos", "Lançamentos"], ["projetos", "Projetos"], ["relatorios", "Relatórios"], ["cadastros", "Contas, centros e categorias"]];

export default function FinanceiroPage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [aba, setAba] = useState<Aba>("painel");
  const [dados, setDados] = useState<DadosFin>({ contas: [], centros: [], categorias: [], projetos: [], painel: null });
  const [filtroRelatorio, setFiltroRelatorio] = useState<FiltroRelatorio | null>(null);
  const [erro, setErro] = useState("");

  const token: string = sessao?.access_token;
  const papel: string = sessao?.perfil?.papel || "";
  const permitido = PAPEIS_FINANCEIRO.includes(papel);

  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [painel, contas, centros, categorias, projetos] = await Promise.all([
        finPainel(token), listarContasFin(token), listarCentrosCusto(token), listarCategoriasFin(token), listarProjetosFin(token),
      ]);
      setDados({ painel, contas, centros, categorias, projetos });
    } catch (e) { setErro((e as Error).message); }
  }, [token]);
  useEffect(() => { if (token && permitido) void carregar(); }, [token, permitido, carregar]);

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;
  if (!permitido) return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-semibold">Financeiro e projetos</h1>
    <p role="alert" className="mt-6 rounded-xl bg-white p-6 text-sm text-gray-600">Seu perfil não acessa o financeiro.</p></div></div>;

  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    <header className="mb-6 border-b border-[#e8e3dc] pb-5">
      <h1 className="text-3xl font-semibold">Financeiro e projetos</h1>
      <p className="mt-2 text-sm text-gray-500">Receitas e despesas por projeto, rateio entre projetos e centros de custo, saldos, alertas de vigência e prestação de contas.</p>
    </header>
    {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
    <div role="tablist" className="mb-5 flex flex-wrap gap-1 border-b border-[#e8e3dc]">
      {ABAS.map(([id, rotulo]) => <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
        className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${aba === id ? "border-[#332652] text-[#332652]" : "border-transparent text-gray-500 hover:text-[#332652]"}`}>{rotulo}</button>)}
    </div>
    {aba === "painel" && <Painel painel={dados.painel} />}
    {aba === "lancamentos" && <Lancamentos dados={dados} token={token} aoMudar={carregar} />}
    {aba === "projetos" && <Projetos dados={dados} token={token} aoMudar={carregar}
      aoPrestarContas={(f) => { setFiltroRelatorio(f); setAba("relatorios"); }} />}
    {aba === "relatorios" && <Relatorios key={filtroRelatorio ? `${filtroRelatorio.projetoId}-${filtroRelatorio.de}` : "geral"} dados={dados} filtroInicial={filtroRelatorio} token={token} />}
    {aba === "cadastros" && <CadastrosFinanceiro dados={dados} token={token} aoMudar={carregar} />}
  </div></div>;
}
