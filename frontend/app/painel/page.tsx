"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Archive, CalendarCheck, Handshake, HeartHandshake, Package, Target, Users, Wallet } from "lucide-react";
import { AuthPanel } from "../auth-panel";
import { obterSessao, painelInicial, type PainelInicial } from "../../src/supabase";
import { MENOS_DE_3, NOTA_MENOS_DE_3, textoContagem } from "../../src/exportacao";
import { moeda } from "../estoque/comum";
import { dataLonga } from "../atividades/util";

type Indicador = { rotulo: string; valor: string | number; alerta?: boolean };
type Cartao = { id: string; titulo: string; href: string; icone: ReactNode; indicadores: Indicador[] };

const ICONE = "h-5 w-5";

/** Monta os cartões só com os blocos que o banco devolveu para o perfil. */
function cartoes(p: PainelInicial): Cartao[] {
  const lista: Cartao[] = [];
  if (p.atendimentos) lista.push({ id: "atendimentos", titulo: "Atendimentos", href: "/atendimentos", icone: <HeartHandshake className={ICONE} />,
    indicadores: [{ rotulo: "Meus atendimentos neste mês", valor: p.atendimentos.meus_no_mes }] });
  if (p.cadastros) lista.push({ id: "cadastros", titulo: "Cadastros", href: "/", icone: <Users className={ICONE} />,
    indicadores: [{ rotulo: "Pessoas com cadastro ativo", valor: textoContagem(p.cadastros.ativos) }, { rotulo: "Acompanhamento prioritário", valor: textoContagem(p.cadastros.prioritarios) }] });
  if (p.atividades) lista.push({ id: "atividades", titulo: p.papel === "educador" ? "Minhas turmas" : "Atividades e turmas", href: "/atividades", icone: <CalendarCheck className={ICONE} />,
    indicadores: [{ rotulo: "Turmas ativas", valor: p.atividades.turmas_ativas }, { rotulo: "Encontros realizados nesta semana", valor: p.atividades.encontros_semana }] });
  if (p.estoque) lista.push({ id: "estoque", titulo: "Estoque e doações", href: "/estoque", icone: <Package className={ICONE} />,
    indicadores: [{ rotulo: "Itens com lote vencido", valor: p.estoque.vencidos, alerta: p.estoque.vencidos > 0 }, { rotulo: "Itens perto do vencimento", valor: p.estoque.a_vencer, alerta: p.estoque.a_vencer > 0 },
      { rotulo: "Abaixo do estoque mínimo", valor: p.estoque.abaixo_minimo, alerta: p.estoque.abaixo_minimo > 0 }] });
  if (p.parceiros) lista.push({ id: "parceiros", titulo: "Parceiros e doadores", href: "/parceiros", icone: <Handshake className={ICONE} />,
    indicadores: [{ rotulo: "Contatos atrasados", valor: p.parceiros.contatos_atrasados, alerta: p.parceiros.contatos_atrasados > 0 }, { rotulo: "Contatos para esta semana", valor: p.parceiros.contatos_semana }] });
  if (p.financeiro) lista.push({ id: "financeiro", titulo: "Financeiro e projetos", href: "/financeiro", icone: <Wallet className={ICONE} />,
    indicadores: [{ rotulo: "Projetos ativos", valor: p.financeiro.projetos_ativos }, { rotulo: "Projetos com alerta de prazo", valor: p.financeiro.alertas, alerta: p.financeiro.alertas > 0 },
      { rotulo: "Saldo dos projetos ativos", valor: moeda(p.financeiro.saldo_total) }] });
  if (p.captacao) lista.push({ id: "captacao", titulo: "Captação de recursos", href: "/captacao", icone: <Target className={ICONE} />,
    indicadores: [{ rotulo: "Campanhas ativas", valor: p.captacao.campanhas_ativas },
      { rotulo: "Média da meta alcançada", valor: p.captacao.percentual_medio === null ? "—" : `${Number(p.captacao.percentual_medio).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` }] });
  if (p.patrimonio) lista.push({ id: "patrimonio", titulo: "Patrimônio", href: "/patrimonio", icone: <Archive className={ICONE} />,
    indicadores: [{ rotulo: "Bens em uso ou guardados", valor: p.patrimonio.bens_ativos }, { rotulo: "Em manutenção", valor: p.patrimonio.em_manutencao, alerta: p.patrimonio.em_manutencao > 0 },
      { rotulo: "Locais sem conferência há 90 dias", valor: p.patrimonio.locais_sem_conferencia_90d, alerta: p.patrimonio.locais_sem_conferencia_90d > 0 }] });
  return lista;
}

export default function PainelPage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [painel, setPainel] = useState<PainelInicial | null>(null);
  const [erro, setErro] = useState("");

  const token: string = sessao?.access_token;
  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);
  useEffect(() => {
    if (!token) return;
    let ativo = true;
    painelInicial(token).then((p) => { if (ativo) setPainel(p); }).catch((e: Error) => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, [token]);

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;

  const lista = painel ? cartoes(painel) : [];
  const temCadastros = Boolean(painel?.cadastros);

  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    <header className="mb-6 border-b border-[#e8e3dc] pb-5">
      <h1 className="text-3xl font-semibold">Olá, {sessao?.perfil?.nome?.split(" ")[0] || "equipe"}</h1>
      <p className="mt-2 text-sm text-gray-500">{painel ? `${dataLonga(painel.hoje)} · ` : ""}Resumo do que precisa de atenção nos módulos do seu perfil.</p>
    </header>
    {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
    {!painel && !erro && <p role="status" className="text-sm text-gray-500">Carregando…</p>}
    {painel && !lista.length && <p className="rounded-xl bg-white p-6 text-sm text-gray-600">Nenhum módulo com indicadores para o seu perfil.</p>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{lista.map((c) => <Link key={c.id} href={c.href} aria-label={`${c.titulo}: abrir o módulo`}
      className="group rounded-2xl border border-[#eee9e2] bg-white p-5 transition-colors hover:border-[#c9bde0] hover:bg-[#fcfbfe] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#332652]">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-[#332652]">{c.icone}{c.titulo}</h2>
      <dl className="mt-4 space-y-2">{c.indicadores.map((i) => <div key={i.rotulo} className="flex items-baseline justify-between gap-3 text-sm">
        <dt className="text-gray-600">{i.rotulo}</dt>
        <dd className={i.valor === MENOS_DE_3 ? "text-gray-500" : `text-xl font-semibold ${i.alerta ? "text-[#9a2f2f]" : "text-[#302942]"}`}>{i.valor}</dd>
      </div>)}</dl>
      <p className="mt-4 text-xs text-[#574778] group-hover:underline">Abrir o módulo →</p>
    </Link>)}</div>
    {temCadastros && <p className="mt-6 text-xs text-gray-500">{NOTA_MENOS_DE_3}</p>}
  </div></div>;
}
