"use client";

import { useEffect, useState } from "react";
import { dataBR, hojeISO } from "../atividades/util";
import {
  ORIGENS_BEM, SITUACOES_BEM, TIPOS_DOCUMENTO_BEM, anexarDocumentoBem, listarLancamentos, numeroBem, obterBem, salvarBem, validarArquivo,
  type BemLista, type LancamentoFin, type OrigemBem, type ParceiroResumo, type SituacaoBem,
} from "../../src/supabase";
import { BuscaParceiro } from "../parceiros/busca-parceiro";
import { Janela, moeda } from "../estoque/comum";
import { paraNumero } from "../financeiro/comum";
import { SeloSituacao, type DadosPat } from "./comum";

const SITUACOES_INICIAIS: SituacaoBem[] = ["em_uso", "guardado", "manutencao"];

/** Cadastro e edição do bem. Na edição, localização e situação só mudam por Transferir/Mudar situação. */
export function BemForm({ bem, dados, token, aoFechar, aoSalvar }: {
  bem: BemLista | null; dados: DadosPat; token: string; aoFechar: () => void; aoSalvar: (mensagem: string) => Promise<void> | void;
}) {
  const edicao = Boolean(bem);
  const [descricao, setDescricao] = useState(bem?.descricao ?? "");
  const [categoriaId, setCategoriaId] = useState(bem?.categoria_id ?? "");
  const [origem, setOrigem] = useState<OrigemBem>(bem?.origem ?? "compra");
  const [projetoId, setProjetoId] = useState(bem?.projeto_id ?? "");
  const [parceiro, setParceiro] = useState<ParceiroResumo | null>(bem?.parceiro_id ? { id: bem.parceiro_id, nome: bem.parceiro ?? "", tipo: bem.parceiro_tipo ?? "outro", cidade: bem.parceiro_cidade } : null);
  const [lancamentoId, setLancamentoId] = useState(bem?.lancamento_id ?? "");
  const [valorTexto, setValorTexto] = useState(bem?.valor_referencia === null || bem?.valor_referencia === undefined ? "" : Number(bem.valor_referencia).toLocaleString("pt-BR", { minimumFractionDigits: 2 }));
  const [documentoNumero, setDocumentoNumero] = useState(bem?.documento_numero ?? "");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [dataEntrada, setDataEntrada] = useState(bem?.data_entrada ?? hojeISO());
  const [localId, setLocalId] = useState(bem?.localizacao_id ?? "");
  const [situacao, setSituacao] = useState<SituacaoBem>("em_uso");
  const [responsavel, setResponsavel] = useState(bem?.responsavel ?? "");
  const [observacao, setObservacao] = useState(bem?.observacao ?? "");
  const [despesas, setDespesas] = useState<LancamentoFin[] | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  // As despesas do financeiro só são carregadas quando a origem é compra.
  useEffect(() => {
    if (origem !== "compra" || despesas !== null) return;
    listarLancamentos({ tipo: "despesa", incluirEstornos: false }, token)
      // Despesa já estornada não pode ser escolhida (a que já estava ligada ao bem continua na lista).
      .then((l) => setDespesas((l?.linhas ?? []).filter((d) => !d.estornado || d.id === bem?.lancamento_id))).catch(() => setDespesas([]));
  }, [origem, despesas, token, bem?.lancamento_id]);

  const categorias = dados.categorias.filter((c) => c.ativo || c.id === categoriaId);
  const locais = dados.locais.filter((l) => l.ativo);
  const valor = valorTexto.trim() ? paraNumero(valorTexto) : null;

  function validar(): string {
    if (descricao.trim().length < 2) return "Informe a descrição do bem.";
    if (!categoriaId) return "Escolha a categoria.";
    if (origem === "projeto" && !projetoId) return "Informe o projeto de origem.";
    if (valor !== null && Number.isNaN(valor)) return "Informe o valor de referência em reais (ex.: 1.250,00).";
    if (valor !== null && valor < 0) return "O valor de referência não pode ser negativo.";
    if (!dataEntrada) return "Informe a data de entrada.";
    if (dataEntrada > hojeISO()) return "A data de entrada não pode ser futura.";
    if (!edicao && !localId) return "Escolha a localização.";
    return arquivo ? validarArquivo(arquivo, TIPOS_DOCUMENTO_BEM) : "";
  }

  async function salvar() {
    const problema = validar();
    if (problema) return setErro(problema);
    setErro(""); setSalvando(true);
    try {
      const id = await salvarBem({
        id: bem?.id ?? null, descricao, categoriaId, origem,
        projetoId: origem === "projeto" || origem === "compra" ? projetoId || null : null,
        parceiroId: origem === "doacao" ? parceiro?.id ?? null : null,
        lancamentoId: origem === "compra" ? lancamentoId || null : null,
        valorReferencia: valor, documentoNumero, dataEntrada, localizacaoId: localId, situacao, responsavel, observacao,
      }, token);
      const numero = bem ? bem.numero : await obterBem(id, token).then((d) => d.bem.numero).catch(() => null);
      let mensagem = bem ? `Bem ${numeroBem(bem.numero)} atualizado.` : numero ? `Bem cadastrado com o número de patrimônio ${numeroBem(numero)}.` : "Bem cadastrado.";
      if (arquivo) {
        try { await anexarDocumentoBem(id, arquivo, token); mensagem += " Documento anexado."; }
        catch (e) { mensagem += ` O documento não foi anexado: ${(e as Error).message} Anexe pela lista.`; }
      }
      await aoSalvar(mensagem);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo={bem ? `Editar bem ${numeroBem(bem.numero)}` : "Novo bem"} aoFechar={aoFechar} larga>
    {!bem && <p className="mt-2 text-sm text-gray-500">O número de patrimônio é gerado automaticamente ao salvar.</p>}
    <div className="form-grade mt-4 sm:grid-cols-2">
      <label className="text-sm sm:col-span-2">Descrição<input value={descricao} maxLength={200} placeholder="Ex.: Mesa de escritório em MDF, 120 cm" onChange={(e) => setDescricao(e.target.value)} /></label>
      <label className="text-sm">Categoria<select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}><option value="">Selecione</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label className="text-sm">Origem<select value={origem} onChange={(e) => setOrigem(e.target.value as OrigemBem)}>{Object.entries(ORIGENS_BEM).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      {(origem === "projeto" || origem === "compra") && <label className="text-sm">Projeto {origem === "compra" && <span className="text-gray-400">(opcional)</span>}
        <select value={projetoId} onChange={(e) => setProjetoId(e.target.value)}><option value="">{origem === "compra" ? "Nenhum" : "Selecione"}</option>{dados.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>}
      {origem === "compra" && <label className="text-sm">Despesa da compra <span className="text-gray-400">(opcional)</span>
        <select value={lancamentoId} onChange={(e) => setLancamentoId(e.target.value)}><option value="">{despesas === null ? "Carregando…" : "Nenhuma"}</option>
          {(despesas ?? []).map((l) => <option key={l.id} value={l.id}>nº {l.numero} · {dataBR(l.data)} · {l.descricao} · {moeda(l.valor)}</option>)}
          {lancamentoId && bem?.lancamento_id === lancamentoId && !(despesas ?? []).some((l) => l.id === lancamentoId) && <option value={lancamentoId}>Lançamento nº {bem.lancamento_numero}</option>}
        </select></label>}
      {origem === "doacao" && <div className="sm:col-span-2"><BuscaParceiro token={token} valor={parceiro} aoMudar={setParceiro} rotulo="Parceiro doador" prefixo="Doado por" /></div>}
      <label className="text-sm">Valor de referência (R$) <span className="text-gray-400">(opcional)</span><input inputMode="decimal" value={valorTexto} placeholder="Ex.: 1.250,00" onChange={(e) => setValorTexto(e.target.value)} /></label>
      <label className="text-sm">Nº da NF/documento <span className="text-gray-400">(opcional)</span><input value={documentoNumero} maxLength={60} onChange={(e) => setDocumentoNumero(e.target.value)} /></label>
      <label className="text-sm">Anexo da NF/documento <span className="text-gray-400">(opcional)</span><input type="file" accept={TIPOS_DOCUMENTO_BEM.join(",")} onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} /></label>
      <label className="text-sm">Data de entrada<input type="date" value={dataEntrada} max={hojeISO()} onChange={(e) => setDataEntrada(e.target.value)} /></label>
      {bem ? <div className="text-sm sm:col-span-2 rounded-xl bg-[#faf9f7] p-3">
        <p>Localização: <strong>{bem.localizacao}</strong> · Situação: <SeloSituacao situacao={bem.situacao} /></p>
        <p className="mt-1 text-xs text-gray-500">Use Transferir/Mudar situação na lista para alterar a localização ou a situação.</p>
      </div> : <>
        <label className="text-sm">Localização<select value={localId} onChange={(e) => setLocalId(e.target.value)}><option value="">Selecione</option>{locais.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}</select></label>
        <label className="text-sm">Situação inicial<select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoBem)}>{SITUACOES_INICIAIS.map((s) => <option key={s} value={s}>{SITUACOES_BEM[s]}</option>)}</select></label>
      </>}
      <label className="text-sm">Responsável <span className="text-gray-400">(opcional)</span><input value={responsavel} maxLength={120} onChange={(e) => setResponsavel(e.target.value)} /></label>
      <label className="text-sm sm:col-span-2">Observação <span className="text-gray-400">(opcional)</span><input value={observacao} maxLength={500} onChange={(e) => setObservacao(e.target.value)} /></label>
    </div>
    {!dados.projetos.length && origem === "projeto" && <p className="mt-3 rounded-xl bg-[#fbf4dc] p-3 text-sm text-[#6d5514]">Nenhum projeto cadastrado. Cadastre o projeto no Financeiro.</p>}
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : bem ? "Salvar alterações" : "Cadastrar bem"}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
  </Janela>;
}
