"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { DIAS_SEMANA, salvarTurma, type Turma } from "../../src/supabase";
import { hojeISO, hora } from "./util";

export function TurmaForm({ turma, atividades, educadores, token, aoSalvar, aoCancelar }: {
  turma?: Turma; atividades: { id: string; nome: string }[]; educadores: { user_id: string; nome: string }[];
  token: string; aoSalvar: () => void; aoCancelar: () => void;
}) {
  const [atividadeId, setAtividadeId] = useState(turma?.atividade_id ?? "");
  const [nome, setNome] = useState(turma?.nome ?? "");
  const [dias, setDias] = useState<number[]>(turma?.dias_semana ?? []);
  const [inicio, setInicio] = useState(hora(turma?.hora_inicio));
  const [fim, setFim] = useState(hora(turma?.hora_fim));
  const [local, setLocal] = useState(turma?.local ?? "");
  const [dataInicio, setDataInicio] = useState(turma?.data_inicio ?? hojeISO());
  const [dataFim, setDataFim] = useState(turma?.data_fim ?? "");
  const [status, setStatus] = useState<"ativa" | "encerrada">(turma?.status ?? "ativa");
  const [escolhidos, setEscolhidos] = useState<string[]>(turma?.educadores.map((e) => e.user_id) ?? []);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  const alternar = <T,>(lista: T[], valor: T) => (lista.includes(valor) ? lista.filter((item) => item !== valor) : [...lista, valor]);

  async function salvar() {
    if (!atividadeId) return setErro("Escolha a atividade.");
    if (nome.trim().length < 2) return setErro("Dê um nome à turma (ex.: Judô — terça à tarde).");
    if (inicio && fim && fim <= inicio) return setErro("O horário final precisa ser depois do inicial.");
    if (dataFim && dataFim < dataInicio) return setErro("A data final não pode ser antes da inicial.");
    setSalvando(true); setErro("");
    try {
      await salvarTurma({ id: turma?.id, atividadeId, nome, dias, inicio, fim, local, dataInicio, dataFim, status, educadores: escolhidos }, token);
      aoSalvar();
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <section>
    <button className="btn btn-link mb-4" onClick={aoCancelar}><ArrowLeft size={16} />Voltar às turmas</button>
    <div className="rounded-2xl border border-[#eee9e2] bg-white p-6">
      <h1 className="text-2xl font-semibold">{turma ? "Editar turma" : "Nova turma"}</h1>
      <p className="mt-1 text-sm text-gray-500">A turma reúne quem participa de uma atividade em dias e horários definidos.</p>
      {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}

      <div className="form-grade mt-6 sm:grid-cols-2">
        <label className="text-sm">Atividade<select value={atividadeId} onChange={(e) => setAtividadeId(e.target.value)}><option value="">Selecione</option>{atividades.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}</select></label>
        <label className="text-sm">Nome da turma<input value={nome} maxLength={120} placeholder="Ex.: Judô — terça à tarde" onChange={(e) => setNome(e.target.value)} /></label>

        <fieldset className="sm:col-span-2"><legend className="text-sm">Dias da semana</legend>
          <div className="mt-2 flex flex-wrap gap-2">{DIAS_SEMANA.map((rotulo, indice) => <button type="button" key={rotulo} aria-pressed={dias.includes(indice)} onClick={() => setDias(alternar(dias, indice))}
            className={`h-9 w-12 rounded-lg border text-sm transition-colors ${dias.includes(indice) ? "border-[#332652] bg-[#332652] text-white" : "border-[#e1dbea] bg-white text-[#332652] hover:bg-[#f6f3fa]"}`}>{rotulo}</button>)}</div>
        </fieldset>

        <label className="text-sm">Horário de início<input type="time" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
        <label className="text-sm">Horário de término<input type="time" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
        <label className="text-sm">Local<input value={local} maxLength={120} placeholder="Ex.: Sala 2" onChange={(e) => setLocal(e.target.value)} /></label>
        {turma && <label className="text-sm">Situação<select value={status} onChange={(e) => setStatus(e.target.value as "ativa" | "encerrada")}><option value="ativa">Ativa</option><option value="encerrada">Encerrada</option></select></label>}
        <label className="text-sm">Início da turma<input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} /></label>
        <label className="text-sm">Término previsto <span className="text-gray-400">(opcional)</span><input type="date" value={dataFim} min={dataInicio} onChange={(e) => setDataFim(e.target.value)} /></label>

        <fieldset className="sm:col-span-2"><legend className="text-sm">Educadores</legend>
          {educadores.length ? <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">{educadores.map((e) => <label key={e.user_id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={escolhidos.includes(e.user_id)} onChange={() => setEscolhidos(alternar(escolhidos, e.user_id))} />{e.nome}</label>)}</div>
            : <p className="mt-2 text-sm text-gray-500">Nenhum usuário com perfil de educação. Crie em “Usuários e acessos” (perfil Educação) e volte aqui.</p>}
        </fieldset>
      </div>

      <div className="form-acoes">
        <button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Salvar turma"}</button>
        <button className="btn btn-secundario" disabled={salvando} onClick={aoCancelar}>Cancelar</button>
      </div>
    </div>
  </section>;
}
