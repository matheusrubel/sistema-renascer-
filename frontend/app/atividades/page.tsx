"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, FileBarChart, Pencil, Plus, Users } from "lucide-react";
import { AuthPanel } from "../auth-panel";
import { BotaoIcone } from "../botao-icone";
import {
  PAPEIS_ATIVIDADES, PAPEIS_GESTAO_TURMAS, listarAtividades, listarEducadores, listarTurmas, obterSessao, type TipoCatalogo, type Turma,
} from "../../src/supabase";
import { TurmaForm } from "./turma-form";
import { Participantes } from "./participantes";
import { Encontro } from "./encontro";
import { Relatorio } from "./relatorio";
import { Catalogo } from "./catalogo";
import { dataBR, diasTexto, horarioTexto } from "./util";

type Tela = { tipo: "lista" } | { tipo: "form"; turma?: Turma } | { tipo: "participantes" | "encontro" | "relatorio"; turma: Turma };

export default function AtividadesPage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [turmas, setTurmas] = useState<Turma[]>([]);
  const [atividades, setAtividades] = useState<{ id: string; nome: string }[]>([]);
  const [educadores, setEducadores] = useState<{ user_id: string; nome: string }[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [tela, setTela] = useState<Tela>({ tipo: "lista" });
  const [verEncerradas, setVerEncerradas] = useState(false);
  const [aba, setAba] = useState<"turmas" | TipoCatalogo>("turmas");

  const token: string = sessao?.access_token;
  const papel: string = sessao?.perfil?.papel || "";
  const gestao = PAPEIS_GESTAO_TURMAS.includes(papel);
  const permitido = PAPEIS_ATIVIDADES.includes(papel);

  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);

  const carregar = useCallback(async () => {
    setCarregando(true); setErro("");
    try {
      const [lista, catalogo, equipe] = await Promise.all([
        listarTurmas(token), listarAtividades(token), gestao ? listarEducadores(token) : Promise.resolve([]),
      ]);
      setTurmas(lista); setAtividades(catalogo); setEducadores(equipe);
    } catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [token, gestao]);
  useEffect(() => { if (token && permitido) void carregar(); }, [token, permitido, carregar]);

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;
  if (!permitido) return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-semibold">Atividades e turmas</h1>
    <p role="alert" className="mt-6 rounded-xl bg-white p-6 text-sm text-gray-600">Seu perfil não acessa o módulo de atividades.</p></div></div>;

  const voltar = () => { setTela({ tipo: "lista" }); void carregar(); };
  const visiveis = turmas.filter((t) => verEncerradas || t.status === "ativa");

  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    {tela.tipo === "lista" && <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-[#e8e3dc] pb-5">
        <div><h1 className="text-3xl font-semibold">Atividades e turmas</h1>
          <p className="mt-2 text-sm text-gray-500">{gestao ? "Monte as turmas e acompanhe frequência, diário e relatórios." : "Suas turmas: registre a frequência e o diário de cada encontro."}</p></div>
        {gestao && aba === "turmas" && <button className="btn btn-primario" onClick={() => setTela({ tipo: "form" })}><Plus size={16} />Nova turma</button>}
      </header>
      {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}

      {gestao && <div role="tablist" className="mb-5 flex gap-1 border-b border-[#e8e3dc]">
        {([["turmas", "Turmas"], ["atividades", "Atividades"], ["programas", "Programas e projetos"], ["beneficios", "Benefícios"]] as const).map(([id, rotulo]) => <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${aba === id ? "border-[#332652] text-[#332652]" : "border-transparent text-gray-500 hover:text-[#332652]"}`}>{rotulo}</button>)}
      </div>}
      {gestao && aba !== "turmas" ? <Catalogo tipo={aba} token={token} aoMudar={() => void carregar()} /> : <>
      <label className="mb-4 flex w-fit items-center gap-2 text-sm text-gray-600"><input type="checkbox" checked={verEncerradas} onChange={(e) => setVerEncerradas(e.target.checked)} />Mostrar turmas encerradas</label>

      <div className="overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Turma</th><th className="p-4">Dias e horário</th><th className="p-4">Educadores</th><th className="p-4">Participantes</th><th className="p-4">Situação</th><th className="p-4">Ações</th></tr></thead>
          <tbody>
            {visiveis.map((t) => <tr key={t.id} className="border-t border-[#f0ede8]">
              <td className="p-4"><span className="font-medium">{t.nome}</span><span className="block text-xs text-gray-500">{t.atividade}{t.local ? ` · ${t.local}` : ""}</span></td>
              <td className="p-4">{diasTexto(t.dias_semana)}<span className="block text-xs text-gray-500">{horarioTexto(t.hora_inicio, t.hora_fim) || "—"}</span></td>
              <td className="p-4">{t.educadores.length ? t.educadores.map((e) => e.nome).join(", ") : <span className="text-gray-400">Sem educador</span>}</td>
              <td className="p-4">{t.participantes}</td>
              <td className="p-4"><span className={`rounded-full px-2 py-0.5 text-xs ${t.status === "ativa" ? "bg-[#e5f4e4] text-[#2b6038]" : "bg-[#efedf3] text-[#5b5470]"}`}>{t.status === "ativa" ? "Ativa" : `Encerrada${t.data_fim ? ` em ${dataBR(t.data_fim)}` : ""}`}</span></td>
              <td className="p-3"><div className="flex items-center gap-0.5">
                <BotaoIcone rotulo="Frequência e diário" icone={<ClipboardCheck size={16} />} aoClicar={() => setTela({ tipo: "encontro", turma: t })} />
                <BotaoIcone rotulo="Relatório da turma" icone={<FileBarChart size={16} />} aoClicar={() => setTela({ tipo: "relatorio", turma: t })} />
                {gestao && <BotaoIcone rotulo="Participantes" icone={<Users size={16} />} aoClicar={() => setTela({ tipo: "participantes", turma: t })} />}
                {gestao && <BotaoIcone rotulo="Editar turma" icone={<Pencil size={16} />} aoClicar={() => setTela({ tipo: "form", turma: t })} />}
              </div></td>
            </tr>)}
            {carregando && <tr><td colSpan={6} className="p-10 text-center text-gray-500">Carregando turmas…</td></tr>}
            {!carregando && !visiveis.length && <tr><td colSpan={6} className="p-10 text-center text-gray-500">{gestao ? "Nenhuma turma ainda. Clique em “Nova turma” para criar a primeira." : "Você ainda não foi vinculado a nenhuma turma. Peça à coordenação ou à recepção."}</td></tr>}
          </tbody>
        </table>
      </div>
      </>}
    </>}

    {tela.tipo === "form" && <TurmaForm turma={tela.turma} atividades={atividades} educadores={educadores} token={token} aoSalvar={voltar} aoCancelar={voltar} />}
    {tela.tipo === "participantes" && <Participantes turma={tela.turma} token={token} aoVoltar={voltar} />}
    {tela.tipo === "encontro" && <Encontro turma={tela.turma} token={token} aoVoltar={voltar} />}
    {tela.tipo === "relatorio" && <Relatorio turma={tela.turma} token={token} aoVoltar={voltar} />}
  </div></div>;
}
