"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Ban, Check, ImagePlus, RotateCcw, Trash2, X } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import {
  abrirEncontro, baixarFotoDiario, enviarFotoDiario, marcarEncontro, registrarFrequencia, removerFotoDiario, salvarDiario,
  type EncontroAberto, type FotoDiario, type Turma,
} from "../../src/supabase";
import { dataLonga, diasTexto, horarioTexto, hojeISO, idadeDe } from "./util";

type Linha = { pessoa_id: string; presente: boolean | null; justificativa: string };

export function Encontro({ turma, token, aoVoltar }: { turma: Turma; token: string; aoVoltar: () => void }) {
  const { confirmar, perguntar } = useDialogos();
  const [data, setData] = useState(hojeISO());
  const [aberto, setAberto] = useState<EncontroAberto | null>(null);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [planejamento, setPlanejamento] = useState("");
  const [relato, setRelato] = useState("");
  const [aba, setAba] = useState<"frequencia" | "diario">("frequencia");
  const [carregando, setCarregando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  const abrir = useCallback(async (dia: string) => {
    setCarregando(true); setErro(""); setAviso("");
    try {
      const resultado = await abrirEncontro(turma.id, dia, token);
      setAberto(resultado);
      setLinhas(resultado.participantes.map((p) => ({ pessoa_id: p.pessoa_id, presente: p.presente ?? null, justificativa: p.justificativa ?? "" })));
      setPlanejamento(resultado.diario?.planejamento ?? "");
      setRelato(resultado.diario?.relato ?? "");
    } catch (e) { setAberto(null); setErro((e as Error).message); }
    finally { setCarregando(false); }
  }, [turma.id, token]);
  useEffect(() => { void abrir(hojeISO()); }, [abrir]);

  const executar = async (acao: () => Promise<void>, mensagem?: string) => {
    setOcupado(true); setErro(""); setAviso("");
    try { await acao(); if (mensagem) setAviso(mensagem); }
    catch (e) { setErro((e as Error).message); }
    finally { setOcupado(false); }
  };

  const marcar = (id: string, presente: boolean | null) => setLinhas((l) => l.map((x) => (x.pessoa_id === id ? { ...x, presente } : x)));
  const justificar = (id: string, texto: string) => setLinhas((l) => l.map((x) => (x.pessoa_id === id ? { ...x, justificativa: texto } : x)));
  const presentes = linhas.filter((l) => l.presente === true).length;
  const ausentes = linhas.filter((l) => l.presente === false).length;
  const semRegistro = linhas.length - presentes - ausentes;

  const salvarFrequencia = () => executar(async () => {
    if (!aberto) return;
    const itens = linhas.filter((l) => l.presente !== null).map((l) => ({ pessoa_id: l.pessoa_id, presente: l.presente as boolean, justificativa: l.justificativa }));
    const total = await registrarFrequencia(aberto.encontro.id, itens, token);
    await abrir(aberto.encontro.data);
    setAviso(`Frequência salva (${total} ${total === 1 ? "registro" : "registros"}).`);
  });

  const cancelar = async () => {
    if (!aberto) return;
    const motivo = await perguntar({ titulo: "Cancelar encontro", mensagem: `O encontro de ${dataLonga(aberto.encontro.data)} não aconteceu. Informe o motivo.`, rotulo: "Motivo", obrigatorio: true, confirmar: "Cancelar encontro" });
    if (motivo === null) return;
    await executar(async () => { await marcarEncontro(aberto.encontro.id, "cancelado", motivo, token); await abrir(aberto.encontro.data); });
  };
  const reabrir = () => executar(async () => { if (aberto) { await marcarEncontro(aberto.encontro.id, "realizado", "", token); await abrir(aberto.encontro.data); } });

  const cancelado = aberto?.encontro.status === "cancelado";

  return <section>
    <button className="btn btn-link mb-4" onClick={aoVoltar}><ArrowLeft size={16} />Voltar às turmas</button>
    <h1 className="text-2xl font-semibold">{turma.nome}</h1>
    <p className="mt-1 text-sm text-gray-500">{turma.atividade} · {diasTexto(turma.dias_semana)} {horarioTexto(turma.hora_inicio, turma.hora_fim)}</p>

    <div className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-48 text-sm">Data do encontro<input type="date" value={data} max={hojeISO()} min={turma.data_inicio} onChange={(e) => setData(e.target.value)} /></label>
      <button className="btn btn-secundario" disabled={carregando || !data} onClick={() => void abrir(data)}>Abrir encontro</button>
      {aberto && !cancelado && <button className="btn btn-secundario" disabled={ocupado} onClick={() => void cancelar()}><Ban size={15} />Cancelar encontro</button>}
    </div>

    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    {carregando && <p role="status" className="mt-6 text-sm text-gray-500">Abrindo encontro…</p>}

    {aberto && cancelado && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e6d28a] bg-[#fbf4dc] p-4 text-sm text-[#6d5514]">
      <span><strong>Encontro cancelado.</strong> {aberto.encontro.motivo_cancelamento}</span>
      <button className="btn btn-secundario" disabled={ocupado} onClick={() => void reabrir()}><RotateCcw size={15} />Reabrir</button></div>}

    {aberto && !cancelado && <>
      <div role="tablist" className="mt-6 flex gap-1 border-b border-[#e8e3dc]">
        {(["frequencia", "diario"] as const).map((id) => <button key={id} role="tab" aria-selected={aba === id} onClick={() => setAba(id)}
          className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${aba === id ? "border-[#332652] text-[#332652]" : "border-transparent text-gray-500 hover:text-[#332652]"}`}>{id === "frequencia" ? "Frequência" : "Diário e fotos"}</button>)}
      </div>

      {aba === "frequencia" && <article className="mt-5 rounded-2xl border border-[#eee9e2] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-lg font-semibold">Lista de chamada</h2><p className="text-sm text-gray-500 first-letter:uppercase">{dataLonga(aberto.encontro.data)}</p></div>
          <p className="text-sm text-gray-600"><strong className="text-[#2b6038]">{presentes}</strong> presentes · <strong className="text-[#9a2f2f]">{ausentes}</strong> ausentes · {semRegistro} sem registro</p>
        </div>
        {!aberto.participantes.length ? <p className="mt-5 text-sm text-gray-500">Esta turma ainda não tem participantes. Peça à coordenação ou à recepção para incluí-los.</p> : <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn btn-secundario" onClick={() => setLinhas((l) => l.map((x) => ({ ...x, presente: true, justificativa: "" })))}><Check size={15} />Todos presentes</button>
            <button className="btn btn-secundario" onClick={() => setLinhas((l) => l.map((x) => ({ ...x, presente: null, justificativa: "" })))}><X size={15} />Limpar</button>
          </div>
          <ul className="mt-4 divide-y divide-[#f0ede8]">{aberto.participantes.map((p) => {
            const linha = linhas.find((l) => l.pessoa_id === p.pessoa_id);
            return <li key={p.pessoa_id} className="flex flex-wrap items-center gap-3 py-3">
              <span className="min-w-48 flex-1 text-sm"><span className="font-medium">{p.nome}</span><span className="ml-2 text-xs text-gray-500">{idadeDe(p.data_nascimento) ?? "—"} anos</span></span>
              <div role="group" aria-label={`Presença de ${p.nome}`} className="flex overflow-hidden rounded-lg border border-[#e1dbea]">
                <button type="button" aria-pressed={linha?.presente === true} onClick={() => marcar(p.pessoa_id, linha?.presente === true ? null : true)} className={`h-9 px-4 text-sm ${linha?.presente === true ? "bg-[#2b6038] text-white" : "bg-white text-[#2b6038] hover:bg-[#e5f4e4]"}`}>Presente</button>
                <button type="button" aria-pressed={linha?.presente === false} onClick={() => marcar(p.pessoa_id, linha?.presente === false ? null : false)} className={`h-9 border-l border-[#e1dbea] px-4 text-sm ${linha?.presente === false ? "bg-[#9a2f2f] text-white" : "bg-white text-[#9a2f2f] hover:bg-[#fbebeb]"}`}>Ausente</button>
              </div>
              {linha?.presente === false && <input aria-label={`Justificativa de ${p.nome}`} placeholder="Justificativa (opcional)" value={linha.justificativa} maxLength={200} onChange={(e) => justificar(p.pessoa_id, e.target.value)} className="w-full sm:w-64" />}
            </li>;
          })}</ul>
          <div className="form-acoes"><button className="btn btn-primario" disabled={ocupado || linhas.every((l) => l.presente === null)} onClick={() => void salvarFrequencia()}>{ocupado ? "Salvando…" : "Salvar frequência"}</button></div></>}
      </article>}

      {aba === "diario" && <Diario aberto={aberto} planejamento={planejamento} relato={relato} setPlanejamento={setPlanejamento} setRelato={setRelato}
        ocupado={ocupado} token={token} aoSalvar={() => executar(async () => { await salvarDiario(aberto.encontro.id, planejamento, relato, token); }, "Diário salvo.")}
        aoMudarFotos={() => abrir(aberto.encontro.data)} confirmar={confirmar} executar={executar} />}
    </>}
  </section>;
}

function Diario({ aberto, planejamento, relato, setPlanejamento, setRelato, ocupado, token, aoSalvar, aoMudarFotos, confirmar, executar }: {
  aberto: EncontroAberto; planejamento: string; relato: string; setPlanejamento: (v: string) => void; setRelato: (v: string) => void;
  ocupado: boolean; token: string; aoSalvar: () => void; aoMudarFotos: () => Promise<void>;
  confirmar: (o: { titulo?: string; mensagem: string; confirmar?: string; perigo?: boolean }) => Promise<boolean>;
  executar: (acao: () => Promise<void>, mensagem?: string) => Promise<void>;
}) {
  const [miniaturas, setMiniaturas] = useState<Record<string, string>>({});
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [legenda, setLegenda] = useState("");
  const [semPessoas, setSemPessoas] = useState(false);
  const [quem, setQuem] = useState<string[]>([]);
  const entrada = useRef<HTMLInputElement>(null);
  const autorizadas = aberto.participantes.filter((p) => p.autoriza_imagem);
  const semAutorizacao = aberto.participantes.length - autorizadas.length;

  // Carrega as fotos (privadas) como imagens locais e libera a memória ao sair.
  useEffect(() => {
    let vivo = true;
    const criadas: string[] = [];
    (async () => {
      const mapa: Record<string, string> = {};
      for (const foto of aberto.fotos) {
        try { const blob = await baixarFotoDiario(foto.caminho, token); const url = URL.createObjectURL(blob); criadas.push(url); mapa[foto.id] = url; } catch { /* foto indisponível */ }
      }
      if (vivo) setMiniaturas(mapa);
    })();
    return () => { vivo = false; criadas.forEach((u) => URL.revokeObjectURL(u)); };
  }, [aberto.fotos, token]);

  const nomeDe = (id: string) => aberto.participantes.find((p) => p.pessoa_id === id)?.nome ?? "Participante";

  async function enviar() {
    if (!arquivo) return;
    await executar(async () => {
      if (!semPessoas && !quem.length) throw new Error("Marque quem aparece na foto ou indique que não há pessoas identificáveis.");
      await enviarFotoDiario(aberto.encontro.id, arquivo, legenda, semPessoas, quem, token);
      setArquivo(null); setLegenda(""); setQuem([]); setSemPessoas(false);
      if (entrada.current) entrada.current.value = "";
      await aoMudarFotos();
    }, "Foto enviada.");
  }

  async function remover(foto: FotoDiario) {
    if (!(await confirmar({ titulo: "Remover foto", mensagem: "A foto será removida deste diário.", confirmar: "Remover", perigo: true }))) return;
    await executar(async () => { await removerFotoDiario(foto, token); await aoMudarFotos(); }, "Foto removida.");
  }

  return <div className="mt-5 space-y-6">
    <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
      <h2 className="text-lg font-semibold">Diário do encontro</h2>
      <div className="form-pilha mt-4">
        <label className="text-sm">Planejamento<textarea rows={3} value={planejamento} onChange={(e) => setPlanejamento(e.target.value)} placeholder="O que estava previsto para este encontro" /></label>
        <label className="text-sm">Registro do que aconteceu<textarea rows={5} value={relato} onChange={(e) => setRelato(e.target.value)} placeholder="Como foi o encontro, observações, ocorrências" /></label>
      </div>
      <div className="form-acoes"><button className="btn btn-primario" disabled={ocupado} onClick={aoSalvar}>Salvar diário</button></div>
    </article>

    <article className="rounded-2xl border border-[#eee9e2] bg-white p-5">
      <h2 className="text-lg font-semibold">Fotos do encontro</h2>
      <p className="mt-1 text-sm text-gray-500">Só é possível identificar na foto quem tem autorização de uso de imagem no cadastro.</p>

      {aberto.fotos.length > 0 && <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{aberto.fotos.map((f) => <li key={f.id} className="overflow-hidden rounded-xl border border-[#eee9e2]">
        <div className="grid aspect-video place-items-center bg-[#f6f3fa]">{miniaturas[f.id] ? <img src={miniaturas[f.id]} alt={f.legenda || "Foto do encontro"} className="h-full w-full object-cover" /> : <span className="text-xs text-gray-400">Carregando…</span>}</div>
        <div className="flex items-start justify-between gap-2 p-3 text-xs">
          <span className="text-gray-600">{f.legenda && <strong className="block text-[#2b2440]">{f.legenda}</strong>}{f.sem_pessoas ? "Sem pessoas identificáveis" : f.pessoas.map(nomeDe).join(", ")}</span>
          <BotaoIcone rotulo="Remover foto" icone={<Trash2 size={16} />} tom="perigo" desabilitado={ocupado} aoClicar={() => void remover(f)} />
        </div></li>)}</ul>}

      <div className="mt-5 rounded-xl border border-dashed border-[#c9bfdb] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input ref={entrada} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
          <button className="btn btn-secundario" onClick={() => entrada.current?.click()}><ImagePlus size={16} />{arquivo ? "Trocar foto" : "Escolher foto"}</button>
          <span className="text-sm text-gray-500">{arquivo ? arquivo.name : "JPG ou PNG, até 5 MB"}</span>
        </div>
        {arquivo && <div className="mt-4 space-y-4">
          <label className="block text-sm">Legenda <span className="text-gray-400">(opcional)</span><input value={legenda} maxLength={150} onChange={(e) => setLegenda(e.target.value)} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={semPessoas} onChange={(e) => { setSemPessoas(e.target.checked); if (e.target.checked) setQuem([]); }} />Sem pessoas identificáveis (materiais, trabalhos, espaço)</label>
          {!semPessoas && <fieldset><legend className="text-sm">Quem aparece na foto</legend>
            {autorizadas.length ? <div className="mt-2 flex flex-wrap gap-x-6 gap-y-2">{autorizadas.map((p) => <label key={p.pessoa_id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={quem.includes(p.pessoa_id)} onChange={() => setQuem((a) => (a.includes(p.pessoa_id) ? a.filter((x) => x !== p.pessoa_id) : [...a, p.pessoa_id]))} />{p.nome}</label>)}</div>
              : <p className="mt-2 text-sm text-gray-500">Nenhum participante com autorização de imagem.</p>}
            {semAutorizacao > 0 && <p className="mt-2 text-xs text-gray-500">{semAutorizacao} {semAutorizacao === 1 ? "participante não aparece" : "participantes não aparecem"} nesta lista por não ter autorização de imagem no cadastro.</p>}
          </fieldset>}
          <button className="btn btn-primario" disabled={ocupado} onClick={() => void enviar()}>Enviar foto</button>
        </div>}
      </div>
    </article>
  </div>;
}
