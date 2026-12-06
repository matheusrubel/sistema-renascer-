"use client";

import { useCallback, useEffect, useState } from "react";
import { AuthPanel } from "../auth-panel";
import { PAPEIS_GESTAO_PARCEIROS, PAPEIS_PARCEIROS, listarEpocas, obterSessao, type Epoca } from "../../src/supabase";
import { ListaParceiros } from "./lista";
import { ParceiroForm } from "./parceiro-form";
import { DetalheParceiroTela } from "./detalhe";
import { Acompanhamento } from "./acompanhamento";
import { Epocas } from "./epocas";
import { mensagemDe } from "./comum";

type Aba = "parceiros" | "acompanhamento" | "epocas";
type Tela = { tipo: "lista" } | { tipo: "form"; parceiroId?: string } | { tipo: "detalhe"; parceiroId: string };

export default function ParceirosPage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [aba, setAba] = useState<Aba>("parceiros");
  const [tela, setTela] = useState<Tela>({ tipo: "lista" });
  const [epocas, setEpocas] = useState<Epoca[]>([]);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const token: string = sessao?.access_token;
  const papel: string = sessao?.perfil?.papel || "";
  const permitido = PAPEIS_PARCEIROS.includes(papel);
  const gestao = PAPEIS_GESTAO_PARCEIROS.includes(papel);

  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);

  const carregar = useCallback(async () => {
    setErro("");
    try { setEpocas((await listarEpocas(token)) ?? []); }
    catch (e) { setErro(mensagemDe(e)); }
  }, [token]);
  useEffect(() => { if (token && permitido) void carregar(); }, [token, permitido, carregar]);

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;
  if (!permitido) return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-semibold">Parceiros e doadores</h1>
    <p role="alert" className="mt-6 rounded-xl bg-white p-6 text-sm text-gray-600">Seu perfil não acessa os parceiros.</p></div></div>;

  const abas: [Aba, string][] = [["parceiros", "Parceiros"], ["acompanhamento", "Acompanhamento"], ...(gestao ? [["epocas", "Épocas"] as [Aba, string]] : [])];
  const voltar = (mensagem = "") => { setTela({ tipo: "lista" }); setAviso(mensagem); };
  const ver = (id: string) => { setAviso(""); setTela({ tipo: "detalhe", parceiroId: id }); };

  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    {tela.tipo === "lista" && <>
      <header className="mb-6 border-b border-[#e8e3dc] pb-5">
        <h1 className="text-3xl font-semibold">Parceiros e doadores</h1>
        <p className="mt-2 text-sm text-gray-500">{gestao ? "Cadastro de parceiros e doadores, contatos, épocas de doação, prospecção e histórico de doações recebidas."
          : "Consulta de parceiros e doadores, contatos e doações recebidas no estoque."}</p>
      </header>
      {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
      {aviso && <p role="status" className="mb-5 rounded-xl bg-[#e5f4e4] p-4 text-sm text-[#2b6038]">{aviso}</p>}
      <div role="tablist" className="mb-5 flex flex-wrap gap-1 border-b border-[#e8e3dc]">
        {abas.map(([id, rotulo]) => <button key={id} role="tab" aria-selected={aba === id} onClick={() => { setAba(id); setAviso(""); }}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${aba === id ? "border-[#332652] text-[#332652]" : "border-transparent text-gray-500 hover:text-[#332652]"}`}>{rotulo}</button>)}
      </div>
      {aba === "parceiros" && <ListaParceiros epocas={epocas} gestao={gestao} token={token} aoNovo={() => { setAviso(""); setTela({ tipo: "form" }); }}
        aoEditar={(id) => { setAviso(""); setTela({ tipo: "form", parceiroId: id }); }} aoVer={ver} />}
      {aba === "acompanhamento" && <Acompanhamento gestao={gestao} token={token} aoVer={ver} />}
      {aba === "epocas" && gestao && <Epocas epocas={epocas} token={token} aoMudar={carregar} />}
    </>}

    {tela.tipo === "form" && gestao && <ParceiroForm key={tela.parceiroId ?? "novo"} parceiroId={tela.parceiroId} epocas={epocas} token={token}
      aoSalvar={(m) => voltar(m)} aoCancelar={() => voltar()} />}
    {tela.tipo === "detalhe" && <DetalheParceiroTela key={tela.parceiroId} parceiroId={tela.parceiroId} gestao={gestao} token={token}
      aoVoltar={() => voltar()} aoEditar={() => setTela({ tipo: "form", parceiroId: tela.parceiroId })} />}
  </div></div>;
}
