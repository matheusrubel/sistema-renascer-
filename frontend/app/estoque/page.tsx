"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "../auth-panel";
import {
  PAPEIS_ESTOQUE, PAPEIS_GESTAO_ESTOQUE, estoqueSaldos, listarCategoriasEstoque, listarDestinosEstoque, obterSessao,
  type CategoriaEstoque, type DestinoEstoque, type SaldosEstoque,
} from "../../src/supabase";
import { Saldo } from "./saldo";
import { Movimentacoes } from "./movimentacoes";
import { CadastrosEstoque } from "./cadastros";

type Aba = "saldo" | "movimentacoes" | "cadastros";

export default function EstoquePage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [aba, setAba] = useState<Aba>("saldo");
  const [saldos, setSaldos] = useState<SaldosEstoque | null>(null);
  const [categorias, setCategorias] = useState<CategoriaEstoque[]>([]);
  const [destinos, setDestinos] = useState<DestinoEstoque[]>([]);
  const [erro, setErro] = useState("");

  const token: string = sessao?.access_token;
  const papel: string = sessao?.perfil?.papel || "";
  const permitido = PAPEIS_ESTOQUE.includes(papel);
  const gestao = PAPEIS_GESTAO_ESTOQUE.includes(papel);

  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const [s, c, d] = await Promise.all([estoqueSaldos(token), listarCategoriasEstoque(token), listarDestinosEstoque(token)]);
      setSaldos(s); setCategorias(c); setDestinos(d);
    } catch (e) { setErro((e as Error).message); }
  }, [token]);
  useEffect(() => { if (token && permitido) void carregar(); }, [token, permitido, carregar]);

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;
  if (!permitido) return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-semibold">Estoque e doações</h1>
    <p role="alert" className="mt-6 rounded-xl bg-white p-6 text-sm text-gray-600">Seu perfil não acessa o estoque.</p></div></div>;

  const abas: [Aba, string][] = [["saldo", "Saldo e validade"], ["movimentacoes", "Movimentações"], ...(gestao ? [["cadastros", "Itens, categorias e destinos"] as [Aba, string]] : [])];

  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    <header className="mb-6 border-b border-[#e8e3dc] pb-5">
      <h1 className="text-3xl font-semibold">Estoque e doações</h1>
      <p className="mt-2 text-sm text-gray-500">Entradas de doações e compras, saídas por destino, saldo por lote e alertas de validade.</p>
    </header>
    {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
    <div role="tablist" className="mb-5 flex gap-1 border-b border-[#e8e3dc]">
      {abas.map(([id, rotulo]) => <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
        className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${aba === id ? "border-[#332652] text-[#332652]" : "border-transparent text-gray-500 hover:text-[#332652]"}`}>{rotulo}</button>)}
    </div>
    {aba === "saldo" && <Saldo saldos={saldos} destinos={destinos} gestao={gestao} token={token} aoMudar={carregar} />}
    {aba === "movimentacoes" && <Movimentacoes itens={saldos?.itens ?? []} destinos={destinos} token={token} />}
    {aba === "cadastros" && gestao && <CadastrosEstoque categorias={categorias} destinos={destinos} itens={saldos?.itens ?? []} diasAlerta={saldos?.dias_alerta ?? 30} token={token} aoMudar={carregar} />}
  </div></div>;
}
