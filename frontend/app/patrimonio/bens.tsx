"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRightLeft, ClipboardCheck, Clock, Eye, FileSpreadsheet, PackageX, Paperclip, Pencil, Printer, RotateCcw } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import { dataBR, escapar } from "../atividades/util";
import {
  MOTIVOS_BAIXA, ORIGENS_BEM, SITUACOES_BEM, TIPOS_DOCUMENTO_BEM, anexarDocumentoBem, listarBens, numeroBem,
  type BemLista, type FiltrosBens, type MotivoBaixa, type OrigemBem, type SituacaoBem,
} from "../../src/supabase";
import { abrirImpressao, baixarXlsx } from "../../src/exportacao";
import { moeda } from "../estoque/comum";
import { ROTULOS_BEM, SeloSituacao, type DadosPat } from "./comum";
import { BemForm } from "./bem-form";
import { FichaBem } from "./bem-detalhe";
import { Movimentar, type TipoMovimentar } from "./movimentar";

const origemTexto = (b: BemLista) => `${ORIGENS_BEM[b.origem]}${b.projeto ? ` · ${b.projeto}` : ""}${b.parceiro ? ` · ${b.parceiro}` : ""}`;

/** Filtros da lista (também usados pelos relatórios). */
export function FiltrosBensPainel({ f, aoMudar, dados, comBusca = true }: { f: FiltrosBens; aoMudar: (f: FiltrosBens) => void; dados: DadosPat; comBusca?: boolean }) {
  const mudar = (parcial: Partial<FiltrosBens>) => aoMudar({ ...f, ...parcial });
  return <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
    {comBusca && <label className="min-w-52 flex-1 text-sm">Buscar<input value={f.busca ?? ""} placeholder="Descrição, nº de patrimônio ou NF" onChange={(e) => mudar({ busca: e.target.value })} /></label>}
    <label className="w-48 text-sm">Categoria<select value={f.categoriaId ?? ""} onChange={(e) => mudar({ categoriaId: e.target.value })}><option value="">Todas</option>{dados.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
    <label className="w-40 text-sm">Localização<select value={f.localizacaoId ?? ""} onChange={(e) => mudar({ localizacaoId: e.target.value })}><option value="">Todas</option>{dados.locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
    <label className="w-44 text-sm">Situação<select value={f.situacao ?? ""} onChange={(e) => mudar({ situacao: e.target.value as FiltrosBens["situacao"] })}>
      <option value="">Ativos (sem baixados)</option>{Object.entries(SITUACOES_BEM).map(([v, r]) => <option key={v} value={v}>{r}</option>)}<option value="todas">Todas, inclusive baixados</option></select></label>
    <label className="w-36 text-sm">Origem<select value={f.origem ?? ""} onChange={(e) => mudar({ origem: e.target.value })}><option value="">Todas</option>{Object.entries(ORIGENS_BEM).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
    <label className="w-48 text-sm">Projeto<select value={f.projetoId ?? ""} onChange={(e) => mudar({ projetoId: e.target.value })}><option value="">Todos</option>{dados.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
    <label className="w-40 text-sm">Entrada de<input type="date" value={f.entradaDe ?? ""} onChange={(e) => mudar({ entradaDe: e.target.value })} /></label>
    <label className="w-40 text-sm">Entrada até<input type="date" value={f.entradaAte ?? ""} min={f.entradaDe} onChange={(e) => mudar({ entradaAte: e.target.value })} /></label>
  </div>;
}

/** Texto dos filtros para o Excel e a impressão. */
export function textoFiltrosBens(f: FiltrosBens, dados: DadosPat): string[] {
  return [
    `Situação: ${f.situacao === "todas" ? "todas, inclusive baixados" : f.situacao ? SITUACOES_BEM[f.situacao as SituacaoBem] : "ativos (sem baixados)"}`,
    f.categoriaId && `Categoria: ${dados.categorias.find((c) => c.id === f.categoriaId)?.nome ?? ""}`,
    f.localizacaoId && `Localização: ${dados.locais.find((l) => l.id === f.localizacaoId)?.nome ?? ""}`,
    f.origem && `Origem: ${ORIGENS_BEM[f.origem as OrigemBem]}`,
    f.projetoId && `Projeto: ${dados.projetos.find((p) => p.id === f.projetoId)?.nome ?? ""}`,
    (f.entradaDe || f.entradaAte) && `Entrada: ${dataBR(f.entradaDe) || "início"} a ${dataBR(f.entradaAte) || "hoje"}`,
    f.busca?.trim() && `Busca: ${f.busca.trim()}`,
  ].filter(Boolean) as string[];
}

/** Colunas dos bens no Excel (lista e relatório). */
export const COLUNAS_BENS = [
  { titulo: "Nº", chave: "numero_texto", largura: 8 }, { titulo: "Descrição", chave: "descricao", largura: 40 }, { titulo: "Categoria", chave: "categoria" },
  { titulo: "Localização", chave: "localizacao" }, { titulo: "Situação", chave: "situacao_texto" }, { titulo: "Origem", chave: "origem_texto" },
  { titulo: "Projeto", chave: "projeto" }, { titulo: "Parceiro", chave: "parceiro", largura: 28 }, { titulo: "Valor de referência", chave: "valor_referencia", tipo: "moeda" as const, largura: 16 },
  { titulo: "NF/documento", chave: "documento_numero" }, { titulo: "Entrada", chave: "data_entrada", tipo: "data" as const, largura: 12 },
  { titulo: "Dias no Instituto", chave: "permanencia_dias", tipo: "numero" as const }, { titulo: "Responsável", chave: "responsavel" },
  { titulo: "Baixa", chave: "data_baixa", tipo: "data" as const, largura: 12 }, { titulo: "Motivo da baixa", chave: "motivo_baixa_texto" },
  { titulo: "Última conferência", chave: "ultima_conferencia_texto", largura: 22 }, { titulo: "Documentos", chave: "qtd_documentos", tipo: "numero" as const },
];
export const linhaExcelBem = (b: BemLista) => ({
  ...b, numero_texto: numeroBem(b.numero), situacao_texto: SITUACOES_BEM[b.situacao], origem_texto: ORIGENS_BEM[b.origem],
  motivo_baixa_texto: b.motivo_baixa ? MOTIVOS_BAIXA[b.motivo_baixa as MotivoBaixa] : "",
  ultima_conferencia_texto: b.ultima_conferencia ? `${dataBR(b.ultima_conferencia.data)} · ${b.ultima_conferencia.encontrado ? "encontrado" : "não encontrado"}` : "",
});

type Mov = { bem: BemLista; tipo: TipoMovimentar } | null;

export function Bens({ dados, token }: { dados: DadosPat; token: string }) {
  const [filtros, setFiltros] = useState<FiltrosBens>({ situacao: "" });
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [lista, setLista] = useState<BemLista[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [form, setForm] = useState<{ bem: BemLista | null } | null>(null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [mov, setMov] = useState<Mov>(null);
  const [historico, setHistorico] = useState<BemLista | null>(null);
  const [anexando, setAnexando] = useState<BemLista | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => { const espera = setTimeout(() => setBuscaAplicada(filtros.busca ?? ""), 350); return () => clearTimeout(espera); }, [filtros.busca]);

  const { busca: _ignorada, ...semBusca } = filtros;
  const chaveFiltros = JSON.stringify(semBusca);
  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setCarregando(true); setErro("");
    try { const r = await listarBens({ ...JSON.parse(chaveFiltros), busca: buscaAplicada }, token); if (n === requisicao.current) setLista(r ?? []); }
    catch (e) { if (n === requisicao.current) setErro((e as Error).message); }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [chaveFiltros, buscaAplicada, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const concluir = async (mensagem: string) => { setForm(null); setMov(null); setAviso(mensagem); await carregar(); };
  const abrirMov = (bem: BemLista, tipo: TipoMovimentar) => { setAviso(""); setErro(""); setMov({ bem, tipo }); };

  async function anexar(arquivo: File | undefined) {
    const alvo = anexando;
    if (arquivoRef.current) arquivoRef.current.value = "";
    if (!arquivo || !alvo) return;
    setAviso(""); setErro("");
    try { await anexarDocumentoBem(alvo.id, arquivo, token); setAviso(`Documento “${arquivo.name}” anexado ao bem ${numeroBem(alvo.numero)}.`); await carregar(); }
    catch (e) { setErro((e as Error).message); }
    finally { setAnexando(null); }
  }

  const filtrosTexto = () => textoFiltrosBens({ ...filtros, busca: buscaAplicada }, dados);

  async function exportar() {
    setErro("");
    try {
      await baixarXlsx("inventario-patrimonial", [{ nome: "Bens", colunas: COLUNAS_BENS, linhas: lista.map(linhaExcelBem) }],
        { titulo: "Instituto de Ação Social Renascer · Inventário patrimonial", filtros: filtrosTexto() });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    const total = lista.reduce((s, b) => s + Number(b.valor_referencia ?? 0), 0);
    const linhas = lista.map((b) => `<tr><td>${escapar(numeroBem(b.numero))}</td><td>${escapar(b.descricao)}</td><td>${escapar(b.categoria)}</td><td>${escapar(b.localizacao)}</td><td>${escapar(SITUACOES_BEM[b.situacao])}</td><td>${escapar(origemTexto(b))}</td><td class="num">${escapar(moeda(b.valor_referencia))}</td><td>${escapar(dataBR(b.data_entrada))}</td></tr>`).join("");
    const ok = abrirImpressao("Inventário patrimonial", `<h1>Instituto de Ação Social Renascer · Inventário patrimonial</h1>
<p class="meta">${filtrosTexto().map(escapar).join(" · ")}</p>
<p class="meta">${lista.length} ${lista.length === 1 ? "bem" : "bens"} · valor de referência total ${escapar(moeda(total))}</p>
<table><thead><tr><th>Nº</th><th>Descrição</th><th>Categoria</th><th>Localização</th><th>Situação</th><th>Origem/projeto</th><th class="num">Valor</th><th>Entrada</th></tr></thead><tbody>${linhas}</tbody></table>`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  const nomeDe = (lista: { id: string; nome: string }[], id: unknown) => (typeof id === "string" ? lista.find((x) => x.id === id)?.nome ?? null : null);
  const valoresHistorico = (campo: string, valor: unknown): string | null => {
    if (valor === null || valor === undefined) return null;
    if (campo === "categoria_id") return nomeDe(dados.categorias, valor);
    if (campo === "localizacao_id") return nomeDe(dados.locais, valor);
    if (campo === "projeto_id") return nomeDe(dados.projetos, valor);
    if (campo === "origem") return ORIGENS_BEM[valor as OrigemBem] ?? null;
    if (campo === "situacao") return SITUACOES_BEM[valor as SituacaoBem] ?? null;
    if (campo === "motivo_baixa") return MOTIVOS_BAIXA[valor as MotivoBaixa] ?? null;
    if (campo === "valor_referencia") return moeda(Number(valor));
    if (campo === "numero") return numeroBem(Number(valor));
    return null;
  };

  return <section>
    <FiltrosBensPainel f={filtros} aoMudar={setFiltros} dados={dados} />

    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button className="btn btn-primario" onClick={() => { setAviso(""); setErro(""); setForm({ bem: null }); }}>Novo bem</button>
      <span className="text-sm text-gray-500">{lista.length} {lista.length === 1 ? "bem" : "bens"}</span>
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!lista.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!lista.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>

    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[1020px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Nº</th><th className="p-4">Descrição</th><th className="p-4">Categoria</th><th className="p-4">Localização</th><th className="p-4">Situação</th><th className="p-4">Origem/projeto</th><th className="p-4 text-right">Valor</th><th className="p-4">Entrada</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {lista.map((b) => {
            const baixado = b.situacao === "baixado";
            return <tr key={b.id} className={`border-t border-[#f0ede8] ${baixado ? "text-gray-500" : ""}`}>
              <td className="p-4 font-mono text-gray-600">{numeroBem(b.numero)}</td>
              <td className="p-4">{b.descricao}
                {b.documento_numero && <span className="block text-xs text-gray-500">NF/doc. {b.documento_numero}</span>}
                {b.responsavel && <span className="block text-xs text-gray-500">Responsável: {b.responsavel}</span>}
                {b.ultima_conferencia && !b.ultima_conferencia.encontrado && <span className="mt-1 inline-block rounded-full bg-[#fbebeb] px-2 py-0.5 text-xs text-[#9a2f2f]">não encontrado em {dataBR(b.ultima_conferencia.data)}</span>}</td>
              <td className="p-4">{b.categoria}</td>
              <td className="p-4">{b.localizacao}</td>
              <td className="p-4"><SeloSituacao situacao={b.situacao} />{baixado && b.motivo_baixa && <span className="block text-xs text-gray-500">{MOTIVOS_BAIXA[b.motivo_baixa]} · {dataBR(b.data_baixa)}</span>}</td>
              <td className="p-4 text-xs text-gray-600">{origemTexto(b)}</td>
              <td className="p-4 text-right">{moeda(b.valor_referencia) || "—"}</td>
              <td className="p-4">{dataBR(b.data_entrada)}</td>
              <td className="p-3"><div className="flex items-center gap-0.5">
                <BotaoIcone rotulo="Ver ficha" icone={<Eye size={16} />} aoClicar={() => setFicha(b.id)} />
                {!baixado && <>
                  <BotaoIcone rotulo="Editar" icone={<Pencil size={16} />} aoClicar={() => { setAviso(""); setErro(""); setForm({ bem: b }); }} />
                  <BotaoIcone rotulo="Transferir" icone={<ArrowRightLeft size={16} />} aoClicar={() => abrirMov(b, "transferencia")} />
                  <BotaoIcone rotulo="Mudar situação" icone={<ClipboardCheck size={16} />} aoClicar={() => abrirMov(b, "situacao")} />
                  <BotaoIcone rotulo="Dar baixa" icone={<PackageX size={16} />} tom="perigo" aoClicar={() => abrirMov(b, "baixa")} />
                </>}
                {baixado && <BotaoIcone rotulo="Reativar" icone={<RotateCcw size={16} />} tom="sucesso" aoClicar={() => abrirMov(b, "reativacao")} />}
                <BotaoIcone rotulo={b.qtd_documentos ? `Anexar documento (${b.qtd_documentos} anexado${b.qtd_documentos > 1 ? "s" : ""})` : "Anexar documento"} icone={<Paperclip size={16} />}
                  aoClicar={() => { setAnexando(b); arquivoRef.current?.click(); }} />
                <BotaoIcone rotulo="Histórico de alterações" icone={<Clock size={16} />} aoClicar={() => setHistorico(b)} />
              </div></td>
            </tr>;
          })}
          {carregando && !lista.length && <tr><td colSpan={9} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !lista.length && <tr><td colSpan={9} className="p-8 text-center text-gray-500">Nenhum bem neste filtro.</td></tr>}
        </tbody>
      </table>
    </div>
    <input ref={arquivoRef} type="file" className="hidden" aria-label="Arquivo do documento" accept={TIPOS_DOCUMENTO_BEM.join(",")}
      onChange={(e) => void anexar(e.target.files?.[0])} />

    {form && <BemForm bem={form.bem} dados={dados} token={token} aoFechar={() => setForm(null)} aoSalvar={concluir} />}
    {ficha && <FichaBem bemId={ficha} token={token} aoFechar={() => setFicha(null)} />}
    {mov && <Movimentar bem={mov.bem} tipo={mov.tipo} dados={dados} token={token} aoFechar={() => setMov(null)} aoSalvar={concluir} />}
    {historico && <HistoricoAlteracoes tabela="pat_bens" registroId={historico.id} titulo={`Histórico · bem ${numeroBem(historico.numero)}`} token={token}
      aoFechar={() => setHistorico(null)} rotulos={ROTULOS_BEM} valores={valoresHistorico} />}
  </section>;
}
