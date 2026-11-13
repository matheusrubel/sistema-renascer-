"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, UserMinus, UserPlus } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import {
  atualizarParticipantes, buscarPessoasParaAtendimento, participantesDaTurma, sugerirParticipantes,
  type ParticipanteTurma, type Turma,
} from "../../src/supabase";
import { dataBR, diasTexto, horarioTexto, idadeDe } from "./util";

type Sugestao = { id: string; nome: string; data_nascimento: string };

export function Participantes({ turma, token, aoVoltar }: { turma: Turma; token: string; aoVoltar: () => void }) {
  const { perguntar } = useDialogos();
  const [ativos, setAtivos] = useState<ParticipanteTurma[]>([]);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<{ id: string; nome_completo: string; data_nascimento: string; status: string }[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const [lista, sugeridas] = await Promise.all([participantesDaTurma(turma.id, token), sugerirParticipantes(turma.id, token)]);
      setAtivos(lista); setSugestoes(sugeridas); setMarcados([]);
    } catch (e) { setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [turma.id, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  useEffect(() => {
    if (busca.trim().length < 2) { setResultados([]); return; }
    const espera = setTimeout(() => {
      buscarPessoasParaAtendimento(busca, token).then(setResultados).catch((e: Error) => setErro(e.message));
    }, 300);
    return () => clearTimeout(espera);
  }, [busca, token]);

  async function alterar(adicionar: string[], remover: string[], motivo = "") {
    setOcupado(true); setErro("");
    try { await atualizarParticipantes(turma.id, adicionar, remover, motivo, token); setBusca(""); await carregar(); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  }

  async function remover(p: ParticipanteTurma) {
    const motivo = await perguntar({ titulo: "Retirar da turma", mensagem: `${p.nome} deixa de participar de “${turma.nome}”. O histórico de presenças é mantido.`, rotulo: "Motivo", obrigatorio: true, confirmar: "Retirar" });
    if (motivo === null) return;
    await alterar([], [p.pessoa_id], motivo);
  }

  const jaNaTurma = new Set(ativos.map((a) => a.pessoa_id));
  const alternar = (id: string) => setMarcados((atual) => (atual.includes(id) ? atual.filter((x) => x !== id) : [...atual, id]));

  return <section>
    <button className="btn btn-link mb-4" onClick={aoVoltar}><ArrowLeft size={16} />Voltar às turmas</button>
    <h1 className="text-2xl font-semibold">{turma.nome}</h1>
    <p className="mt-1 text-sm text-gray-500">{turma.atividade} · {diasTexto(turma.dias_semana)} {horarioTexto(turma.hora_inicio, turma.hora_fim)}</p>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
        <h2 className="text-lg font-semibold">Participantes ({ativos.length})</h2>
        {carregando ? <p className="mt-4 text-sm text-gray-500">Carregando…</p> : !ativos.length ? <p className="mt-4 text-sm text-gray-500">Ninguém na turma ainda. Use as sugestões ou a busca ao lado.</p> :
          <ul className="mt-3 divide-y divide-[#f0ede8]">{ativos.map((p) => <li key={p.pessoa_id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <span><span className="font-medium">{p.nome}</span><span className="block text-xs text-gray-500">{idadeDe(p.data_nascimento) ?? "—"} anos · entrou em {dataBR(p.data_entrada)}</span></span>
            <BotaoIcone rotulo="Retirar da turma" icone={<UserMinus size={16} />} tom="perigo" desabilitado={ocupado} aoClicar={() => void remover(p)} />
          </li>)}</ul>}
      </article>

      <div className="space-y-6">
        <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
          <h2 className="text-lg font-semibold">Sugestões do cadastro</h2>
          <p className="mt-1 text-sm text-gray-500">Pessoas que escolheram “{turma.atividade}” no cadastro e ainda não estão na turma.</p>
          {carregando ? null : !sugestoes.length ? <p className="mt-4 text-sm text-gray-500">Sem sugestões no momento.</p> : <>
            <ul className="mt-3 max-h-64 divide-y divide-[#f0ede8] overflow-y-auto">{sugestoes.map((s) => <li key={s.id}><label className="flex cursor-pointer items-center gap-3 py-2.5 text-sm"><input type="checkbox" checked={marcados.includes(s.id)} onChange={() => alternar(s.id)} /><span className="flex-1">{s.nome}</span><span className="text-xs text-gray-500">{idadeDe(s.data_nascimento) ?? "—"} anos</span></label></li>)}</ul>
            <div className="mt-4 flex flex-wrap gap-3">
              <button className="btn btn-primario" disabled={!marcados.length || ocupado} onClick={() => void alterar(marcados, [])}><UserPlus size={16} />Adicionar {marcados.length ? `(${marcados.length})` : "selecionados"}</button>
              <button className="btn btn-secundario" onClick={() => setMarcados(marcados.length === sugestoes.length ? [] : sugestoes.map((s) => s.id))}>{marcados.length === sugestoes.length ? "Desmarcar todos" : "Marcar todos"}</button>
            </div></>}
        </article>

        <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
          <h2 className="text-lg font-semibold">Adicionar outra pessoa</h2>
          <label className="mt-3 block text-sm">Buscar pelo nome<input value={busca} placeholder="Digite ao menos 2 letras" onChange={(e) => setBusca(e.target.value)} /></label>
          {resultados.length > 0 && <ul className="mt-3 divide-y divide-[#f0ede8] rounded-xl border border-[#eee9e2]">{resultados.filter((r) => r.status === "ativo").map((r) => <li key={r.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
            <span>{r.nome_completo}<span className="ml-2 text-xs text-gray-500">{dataBR(r.data_nascimento)}</span></span>
            {jaNaTurma.has(r.id) ? <span className="text-xs text-gray-400">Já na turma</span> : <BotaoIcone rotulo="Adicionar à turma" icone={<UserPlus size={16} />} tom="sucesso" desabilitado={ocupado} aoClicar={() => void alterar([r.id], [])} />}
          </li>)}</ul>}
        </article>
      </div>
    </div>
  </section>;
}
