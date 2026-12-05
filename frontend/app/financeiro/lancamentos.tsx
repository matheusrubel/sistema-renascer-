"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, FileSpreadsheet, Paperclip, Printer, Undo2 } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { dataBR, escapar, hojeISO } from "../atividades/util";
import {
  TIPOS_COMPROVANTE, TIPOS_LANCAMENTO, anexarComprovanteFin, baixarComprovanteFin, estornarLancamento, listarLancamentos, registrarLancamento,
  validarArquivo, vendasBazarPendentes, type LancamentoFin, type ModoRateio, type ParceiroResumo, type TipoLancamento,
} from "../../src/supabase";
import { BuscaParceiro } from "../parceiros/busca-parceiro";
import { SeletorCampanha } from "../captacao/seletor-campanha";
import { abrirImpressao, baixarXlsx } from "../../src/exportacao";
import { Janela, moeda } from "../estoque/comum";
import { inicioDoMes, paraNumero, percentualTexto, textoConta, type DadosFin } from "./comum";
import { RateioEditor, novaLinhaRateio, paraEntrada, resumoRateio, validarRateio, valoresDasParcelas, type LinhaRateio } from "./rateio";
import { LancarBazar } from "./bazar";

const ORIGEM: Record<LancamentoFin["origem"], string> = { manual: "Manual", bazar: "Bazar", estorno: "Estorno" };
const resumoProjetos = (l: LancamentoFin) => l.rateios.map((r) => `${r.projeto}${r.centro_custo ? ` / ${r.centro_custo}` : ""}${l.rateios.length > 1 && r.percentual !== null ? ` ${percentualTexto(r.percentual)}` : ""}`).join(" · ");

export function Lancamentos({ dados, token, aoMudar }: { dados: DadosFin; token: string; aoMudar: () => Promise<void> }) {
  const { perguntar } = useDialogos();
  const [de, setDe] = useState(inicioDoMes());
  const [ate, setAte] = useState(hojeISO());
  const [tipo, setTipo] = useState("");
  const [projetoId, setProjetoId] = useState("");
  const [centroId, setCentroId] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [contaId, setContaId] = useState("");
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [lista, setLista] = useState<{ total: number; linhas: LancamentoFin[] }>({ total: 0, linhas: [] });
  const [pendentesBazar, setPendentesBazar] = useState(0);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [novo, setNovo] = useState(false);
  const [bazar, setBazar] = useState(false);
  const [detalhe, setDetalhe] = useState<LancamentoFin | null>(null);
  const [anexando, setAnexando] = useState<string | null>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);
  const filtroPorParcela = Boolean(projetoId || centroId);

  useEffect(() => { const espera = setTimeout(() => setBuscaAplicada(busca), 350); return () => clearTimeout(espera); }, [busca]);

  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setCarregando(true); setErro("");
    try {
      const [l, pendentes] = await Promise.all([
        listarLancamentos({ de, ate, tipo, projetoId, centroCustoId: centroId, categoriaId, contaId, busca: buscaAplicada }, token),
        vendasBazarPendentes(token).catch(() => []),
      ]);
      if (n !== requisicao.current) return;
      setLista(l ?? { total: 0, linhas: [] }); setPendentesBazar(pendentes.length);
      setDetalhe((atual) => (atual ? l?.linhas.find((x) => x.id === atual.id) ?? null : null));
    } catch (e) { if (n === requisicao.current) setErro((e as Error).message); }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [de, ate, tipo, projetoId, centroId, categoriaId, contaId, buscaAplicada, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  const concluir = async (mensagem: string) => { setNovo(false); setBazar(false); setAviso(mensagem); await Promise.all([carregar(), aoMudar()]); };

  async function estornar(l: LancamentoFin) {
    setAviso(""); setErro("");
    const motivo = await perguntar({ titulo: `Estornar lançamento nº ${l.numero}`, mensagem: "O estorno cria um lançamento inverso; o original é mantido.", rotulo: "Motivo do estorno", obrigatorio: true, confirmar: "Estornar" });
    if (motivo === null) return;
    try { await estornarLancamento(l.id, motivo, token); await concluir(`Lançamento nº ${l.numero} estornado.`); }
    catch (e) { setErro((e as Error).message); }
  }

  async function anexar(arquivo: File | undefined) {
    const alvo = anexando;
    if (arquivoRef.current) arquivoRef.current.value = "";
    if (!arquivo || !alvo) return;
    setAviso(""); setErro("");
    try { await anexarComprovanteFin(alvo, arquivo, token); setAviso(`Comprovante “${arquivo.name}” anexado.`); await carregar(); }
    catch (e) { setErro((e as Error).message); }
    finally { setAnexando(null); }
  }

  const filtrosTexto = () => [
    `Período: ${dataBR(de) || "início"} a ${dataBR(ate) || "hoje"}`,
    tipo && `Tipo: ${TIPOS_LANCAMENTO[tipo as TipoLancamento]}`,
    projetoId && `Projeto: ${dados.projetos.find((p) => p.id === projetoId)?.nome ?? ""}`,
    centroId && `Centro de custo: ${dados.centros.find((c) => c.id === centroId)?.nome ?? ""}`,
    categoriaId && `Categoria: ${dados.categorias.find((c) => c.id === categoriaId)?.nome ?? ""}`,
    contaId && `Conta: ${dados.contas.find((c) => c.id === contaId)?.descricao ?? ""}`,
    buscaAplicada.trim() && `Busca: ${buscaAplicada.trim()}`,
  ].filter(Boolean) as string[];

  async function exportar() {
    setErro("");
    try {
      await baixarXlsx(`lancamentos-financeiros-${de || "inicio"}-a-${ate || "hoje"}`, [{
        nome: "Lançamentos",
        colunas: [
          { titulo: "Nº", chave: "numero", tipo: "numero", largura: 8 }, { titulo: "Data", chave: "data", tipo: "data", largura: 12 },
          { titulo: "Tipo", chave: "tipo" }, { titulo: "Descrição", chave: "descricao", largura: 40 }, { titulo: "Documento", chave: "documento" },
          { titulo: "Categoria", chave: "categoria" }, { titulo: "Parceiro", chave: "parceiro", largura: 28 }, { titulo: "Campanha", chave: "campanha", largura: 28 }, { titulo: "Conta", chave: "conta", largura: 30 }, { titulo: "Projetos (rateio)", chave: "projetos", largura: 45 },
          { titulo: "Valor", chave: "valor", tipo: "moeda", largura: 14 },
          ...(filtroPorParcela ? [{ titulo: "Valor no filtro", chave: "valor_no_filtro", tipo: "moeda" as const, largura: 14 }] : []),
          { titulo: "Origem", chave: "origem" }, { titulo: "Situação", chave: "situacao" }, { titulo: "Comprovantes", chave: "comprovantes", tipo: "numero" },
          { titulo: "Registrado por", chave: "registrado_por" },
        ],
        linhas: lista.linhas.map((l) => ({
          ...l, tipo: TIPOS_LANCAMENTO[l.tipo], projetos: resumoProjetos(l), origem: ORIGEM[l.origem], comprovantes: l.comprovantes.length,
          situacao: l.estornado ? `Estornado (nº ${l.estorno?.numero ?? ""})` : l.origem === "estorno" ? `Estorno do nº ${l.estorno_de_numero}` : "",
        })),
      }], { titulo: "Instituto de Ação Social Renascer · Lançamentos financeiros", filtros: filtrosTexto() });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    const totalReceitas = lista.linhas.filter((l) => l.tipo === "receita").reduce((s, l) => s + Number(filtroPorParcela ? l.valor_no_filtro : l.valor), 0);
    const totalDespesas = lista.linhas.filter((l) => l.tipo === "despesa").reduce((s, l) => s + Number(filtroPorParcela ? l.valor_no_filtro : l.valor), 0);
    const linhas = lista.linhas.map((l) => `<tr><td>${l.numero}</td><td>${escapar(dataBR(l.data))}</td><td>${escapar(TIPOS_LANCAMENTO[l.tipo])}</td><td>${escapar(l.descricao)}${l.documento ? `<br><small>Doc. ${escapar(l.documento)}</small>` : ""}${l.estornado ? "<br><small>estornado</small>" : ""}</td><td>${escapar(l.categoria)}</td><td>${escapar(resumoProjetos(l))}</td><td class="num">${escapar(moeda(filtroPorParcela ? l.valor_no_filtro : l.valor))}</td></tr>`).join("");
    const ok = abrirImpressao("Lançamentos financeiros", `<h1>Instituto de Ação Social Renascer · Lançamentos financeiros</h1>
<p class="meta">${filtrosTexto().map(escapar).join(" · ")}</p>
<p class="meta">Receitas ${escapar(moeda(totalReceitas))} · Despesas ${escapar(moeda(totalDespesas))} · Resultado ${escapar(moeda(totalReceitas - totalDespesas))}${filtroPorParcela ? " (valores das parcelas do filtro)" : ""}</p>
<table><thead><tr><th>Nº</th><th>Data</th><th>Tipo</th><th>Descrição</th><th>Categoria</th><th>Projetos</th><th class="num">Valor</th></tr></thead><tbody>${linhas}</tbody></table>`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  const projetosAtivos = dados.projetos.filter((p) => p.situacao === "ativo");
  return <section>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="w-40 text-sm">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-40 text-sm">Até<input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} /></label>
      <label className="w-36 text-sm">Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option><option value="receita">Receitas</option><option value="despesa">Despesas</option></select></label>
      <label className="w-48 text-sm">Projeto<select value={projetoId} onChange={(e) => setProjetoId(e.target.value)}><option value="">Todos</option>{dados.projetos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
      <label className="w-44 text-sm">Centro de custo<select value={centroId} onChange={(e) => setCentroId(e.target.value)}><option value="">Todos</option>{dados.centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label className="w-48 text-sm">Categoria<select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}><option value="">Todas</option>{dados.categorias.map((c) => <option key={c.id} value={c.id}>{c.nome} ({TIPOS_LANCAMENTO[c.tipo].toLowerCase()})</option>)}</select></label>
      <label className="w-48 text-sm">Conta<select value={contaId} onChange={(e) => setContaId(e.target.value)}><option value="">Todas</option>{dados.contas.map((c) => <option key={c.id} value={c.id}>{c.descricao}</option>)}</select></label>
      <label className="min-w-52 flex-1 text-sm">Buscar<input value={busca} placeholder="Descrição, documento ou nº" onChange={(e) => setBusca(e.target.value)} /></label>
    </div>

    <div className="mt-4 flex flex-wrap items-center gap-2">
      <button className="btn btn-primario" onClick={() => { setAviso(""); setErro(""); setNovo(true); }}>Novo lançamento</button>
      <button className="btn btn-secundario" onClick={() => { setAviso(""); setErro(""); setBazar(true); }}>Lançar bazar ({pendentesBazar})</button>
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!lista.linhas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!lista.linhas.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>

    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}
    {lista.total > lista.linhas.length && <p className="mt-4 rounded-xl bg-[#fbf4dc] p-3 text-sm text-[#6d5514]">Mostrando os {lista.linhas.length} lançamentos mais recentes de {lista.total}. Use os filtros para ver os demais.</p>}

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[980px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Nº</th><th className="p-4">Data</th><th className="p-4">Tipo</th><th className="p-4">Descrição</th><th className="p-4">Categoria</th><th className="p-4">Projetos</th><th className="p-4 text-right">Valor</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {lista.linhas.map((l) => <tr key={l.id} className="border-t border-[#f0ede8]">
            <td className="p-4 text-gray-500">{l.numero}</td>
            <td className="p-4">{dataBR(l.data)}</td>
            <td className="p-4"><span className={`rounded-full px-2 py-0.5 text-xs ${l.tipo === "receita" ? "bg-[#e5f4e4] text-[#2b6038]" : "bg-[#fbebeb] text-[#9a2f2f]"}`}>{TIPOS_LANCAMENTO[l.tipo]}</span></td>
            <td className="p-4"><span className={l.estornado ? "line-through decoration-gray-400" : ""}>{l.descricao}</span>
              {l.documento && <span className="block text-xs text-gray-500">Doc. {l.documento}</span>}
              {l.parceiro && <span className="block text-xs text-gray-500">Parceiro: {l.parceiro}</span>}
              {l.campanha && <span className="block text-xs text-gray-500">Campanha: {l.campanha}</span>}
              {l.estornado && <span className="mt-1 inline-block rounded-full bg-[#f0ede8] px-2 py-0.5 text-xs text-gray-600">estornado</span>}
              {l.origem !== "manual" && <span className="ml-1 mt-1 inline-block rounded-full bg-[#f3eef9] px-2 py-0.5 text-xs text-[#4b3b73]">{ORIGEM[l.origem]}{l.estorno_de_numero ? ` do nº ${l.estorno_de_numero}` : ""}</span>}</td>
            <td className="p-4">{l.categoria}</td>
            <td className="p-4 text-xs text-gray-600">{resumoProjetos(l)}</td>
            <td className={`p-4 text-right font-medium ${l.tipo === "receita" ? "text-[#2b6038]" : "text-[#9a2f2f]"} ${l.estornado ? "line-through decoration-gray-400" : ""}`}>{moeda(l.valor)}
              {filtroPorParcela && Number(l.valor_no_filtro) !== Number(l.valor) && <span className="block text-xs font-normal text-gray-500">no filtro: {moeda(l.valor_no_filtro)}</span>}</td>
            <td className="p-3"><div className="flex items-center gap-0.5">
              <BotaoIcone rotulo="Ver detalhes" icone={<Eye size={16} />} aoClicar={() => setDetalhe(l)} />
              <BotaoIcone rotulo={l.comprovantes.length ? `Anexar comprovante (${l.comprovantes.length} anexado${l.comprovantes.length > 1 ? "s" : ""})` : "Anexar comprovante"} icone={<Paperclip size={16} />}
                aoClicar={() => { setAnexando(l.id); arquivoRef.current?.click(); }} />
              {!l.estornado && l.origem !== "estorno" && <BotaoIcone rotulo="Estornar" icone={<Undo2 size={16} />} tom="perigo" aoClicar={() => void estornar(l)} />}
            </div></td>
          </tr>)}
          {carregando && !lista.linhas.length && <tr><td colSpan={8} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !lista.linhas.length && <tr><td colSpan={8} className="p-8 text-center text-gray-500">Nenhum lançamento neste filtro.</td></tr>}
        </tbody>
      </table>
    </div>
    <input ref={arquivoRef} type="file" className="hidden" aria-label="Arquivo do comprovante" accept={TIPOS_COMPROVANTE.join(",")}
      onChange={(e) => void anexar(e.target.files?.[0])} />

    {novo && <NovoLancamentoJanela dados={dados} projetosAtivos={projetosAtivos} token={token} aoFechar={() => setNovo(false)} aoSalvar={concluir} />}
    {bazar && <LancarBazar dados={dados} projetosAtivos={projetosAtivos} token={token} aoFechar={() => setBazar(false)} aoSalvar={concluir} />}
    {detalhe && <DetalhesLancamento lancamento={detalhe} token={token} aoFechar={() => setDetalhe(null)} aoErro={setErro} />}
  </section>;
}

function NovoLancamentoJanela({ dados, projetosAtivos, token, aoFechar, aoSalvar }: {
  dados: DadosFin; projetosAtivos: DadosFin["projetos"]; token: string; aoFechar: () => void; aoSalvar: (m: string) => Promise<void>;
}) {
  const { confirmar } = useDialogos();
  const [tipo, setTipo] = useState<TipoLancamento>("despesa");
  const [data, setData] = useState(hojeISO());
  const [descricao, setDescricao] = useState("");
  const [valorTexto, setValorTexto] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [contaId, setContaId] = useState("");
  const [documento, setDocumento] = useState("");
  const [observacao, setObservacao] = useState("");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [projetoId, setProjetoId] = useState("");
  const [centroId, setCentroId] = useState("");
  const [parceiro, setParceiro] = useState<ParceiroResumo | null>(null);
  const [campanhaId, setCampanhaId] = useState("");
  const [modo, setModo] = useState<ModoRateio>("percentual");
  const [linhas, setLinhas] = useState<LinhaRateio[]>([novaLinhaRateio("100")]);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const valor = paraNumero(valorTexto);
  const categorias = dados.categorias.filter((c) => c.ativo && c.tipo === tipo);
  const contas = dados.contas.filter((c) => c.ativo || c.id === contaId);
  const centros = dados.centros.filter((c) => c.ativo);
  const fechado = tipo === "receita" || resumoRateio(modo, linhas, valor > 0 ? valor : 0).fechado;
  const saldoDe = useMemo(() => new Map((dados.painel?.projetos ?? []).map((p) => [p.id, Number(p.saldo)])), [dados.painel]);

  const trocarTipo = (t: TipoLancamento) => { setTipo(t); setCategoriaId(""); setErro(""); };
  const escolherProjeto = (id: string) => { setProjetoId(id); const conta = dados.projetos.find((p) => p.id === id)?.conta_id; if (conta) setContaId(conta); };

  function validar(): string {
    if (!data) return "Informe a data.";
    if (data > hojeISO()) return "A data do lançamento não pode ser futura.";
    if (descricao.trim().length < 2) return "Informe a descrição.";
    if (!(valor > 0)) return "Informe um valor maior que zero.";
    if (!categoriaId) return tipo === "receita" ? "Escolha uma categoria de receita." : "Escolha uma categoria de despesa.";
    if (tipo === "receita") return projetoId ? "" : "Informe o projeto.";
    return validarRateio(modo, linhas, valor, dados.projetos);
  }

  async function salvar() {
    const problema = validar() || (arquivo ? validarArquivo(arquivo, TIPOS_COMPROVANTE) : "");
    if (problema) return setErro(problema);
    setErro("");
    // Avisos que não bloqueiam: data fora da vigência e despesa maior que o saldo do projeto.
    const usados = tipo === "receita" ? [{ id: projetoId, parcela: valor }] : (() => { const v = valoresDasParcelas(modo, linhas, valor); return linhas.map((l, i) => ({ id: l.projetoId, parcela: v[i] })); })();
    const foraDaVigencia = [...new Set(usados.map((u) => u.id))].map((id) => dados.projetos.find((p) => p.id === id)).filter((p) => p && (data < p.inicio || data > p.fim)).map((p) => p!.nome);
    if (foraDaVigencia.length && !(await confirmar({ titulo: "Data fora da vigência", mensagem: `A data está fora da vigência de ${foraDaVigencia.join(", ")}. Registrar mesmo assim?`, confirmar: "Registrar" }))) return;
    if (tipo === "despesa") {
      const porProjeto = new Map<string, number>();
      for (const u of usados) porProjeto.set(u.id, (porProjeto.get(u.id) ?? 0) + u.parcela);
      const acima = [...porProjeto.entries()].filter(([id, v]) => v > (saldoDe.get(id) ?? 0));
      if (acima.length && !(await confirmar({ titulo: "Despesa maior que o saldo", mensagem: `${acima.map(([id, v]) => `${dados.projetos.find((p) => p.id === id)?.nome}: despesa de ${moeda(v)} e saldo de ${moeda(saldoDe.get(id) ?? 0)}`).join("; ")}. Registrar mesmo assim?`, confirmar: "Registrar" }))) return;
    }
    setSalvando(true);
    try {
      const rateios = tipo === "receita" ? [{ projetoId, centroCustoId: centroId || null, percentual: 100 }] : paraEntrada(modo, linhas);
      const id = await registrarLancamento({ tipo, data, descricao, valor, categoriaId, contaId: contaId || null, documento, observacao, modo: tipo === "receita" ? "percentual" : modo, parceiroId: tipo === "receita" ? parceiro?.id ?? null : null, campanhaId: tipo === "receita" ? campanhaId || null : null }, rateios, token);
      let mensagem = `${TIPOS_LANCAMENTO[tipo]} de ${moeda(valor)} registrada.`;
      if (arquivo) {
        try { await anexarComprovanteFin(id, arquivo, token); mensagem += " Comprovante anexado."; }
        catch (e) { mensagem += ` O comprovante não foi anexado: ${(e as Error).message} Anexe pela lista.`; }
      }
      await aoSalvar(mensagem);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  const botaoTipo = (t: TipoLancamento) => <button type="button" aria-pressed={tipo === t} onClick={() => trocarTipo(t)}
    className={`rounded-lg px-4 py-1.5 text-sm font-medium transition-colors ${tipo === t ? (t === "receita" ? "bg-[#2b6038] text-white" : "bg-[#9a2f2f] text-white") : "text-[#574778] hover:bg-[#f0ecf7]"}`}>{TIPOS_LANCAMENTO[t]}</button>;

  return <Janela titulo="Novo lançamento" aoFechar={aoFechar} larga>
    <div role="group" aria-label="Tipo do lançamento" className="mt-4 inline-flex gap-1 rounded-xl bg-[#f6f3fa] p-1">{botaoTipo("receita")}{botaoTipo("despesa")}</div>
    <div className="form-grade mt-4 sm:grid-cols-2">
      <label className="text-sm">Data<input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></label>
      <label className="text-sm">Valor (R$)<input inputMode="decimal" value={valorTexto} placeholder="Ex.: 1.000,00" onChange={(e) => setValorTexto(e.target.value)} /></label>
      <label className="text-sm sm:col-span-2">Descrição<input value={descricao} maxLength={200} placeholder={tipo === "receita" ? "Ex.: Repasse da 1ª parcela do termo" : "Ex.: Compra de material pedagógico"} onChange={(e) => setDescricao(e.target.value)} /></label>
      <label className="text-sm">Categoria<select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)}><option value="">Selecione</option>{categorias.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
      <label className="text-sm">Conta bancária <span className="text-gray-400">(opcional)</span><select value={contaId} onChange={(e) => setContaId(e.target.value)}><option value="">Nenhuma</option>{contas.map((c) => <option key={c.id} value={c.id}>{textoConta(c)}</option>)}</select></label>
      <label className="text-sm">Documento <span className="text-gray-400">(NF, recibo)</span><input value={documento} maxLength={60} onChange={(e) => setDocumento(e.target.value)} /></label>
      <label className="text-sm">Comprovante <span className="text-gray-400">(opcional)</span><input type="file" accept={TIPOS_COMPROVANTE.join(",")} onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} /></label>
      <label className="text-sm sm:col-span-2">Observação <span className="text-gray-400">(opcional)</span><input value={observacao} maxLength={500} onChange={(e) => setObservacao(e.target.value)} /></label>
      {tipo === "receita" && <>
        <label className="text-sm">Projeto<select value={projetoId} onChange={(e) => escolherProjeto(e.target.value)}><option value="">Selecione</option>{projetosAtivos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
        <label className="text-sm">Centro de custo <span className="text-gray-400">(opcional)</span><select value={centroId} onChange={(e) => setCentroId(e.target.value)}><option value="">Nenhum</option>{centros.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}</select></label>
        <div className="sm:col-span-2"><BuscaParceiro token={token} valor={parceiro} aoMudar={setParceiro} rotulo="Parceiro" /></div>
        <SeletorCampanha token={token} valor={campanhaId} aoMudar={(id) => setCampanhaId(id)} />
      </>}
    </div>
    {tipo === "despesa" && <div className="mt-4"><RateioEditor modo={modo} aoMudarModo={setModo} linhas={linhas} aoMudar={setLinhas} total={valor > 0 ? valor : 0} projetos={projetosAtivos} centros={centros} /></div>}
    {!projetosAtivos.length && <p className="mt-3 rounded-xl bg-[#fbf4dc] p-3 text-sm text-[#6d5514]">Nenhum projeto ativo. Cadastre um projeto na aba “Projetos”.</p>}
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    <div className="form-acoes"><button className="btn btn-primario" disabled={salvando || !fechado} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Registrar lançamento"}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
  </Janela>;
}

function DetalhesLancamento({ lancamento: l, token, aoFechar, aoErro }: { lancamento: LancamentoFin; token: string; aoFechar: () => void; aoErro: (m: string) => void }) {
  async function baixar(c: LancamentoFin["comprovantes"][number]) {
    try {
      const blob = await baixarComprovanteFin(c.caminho, token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = c.nome || c.caminho.split("/").pop() || "comprovante";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { aoErro((e as Error).message); aoFechar(); }
  }
  const linha = (rotulo: string, valor: React.ReactNode) => valor ? <div className="flex gap-3 py-1"><dt className="w-36 shrink-0 text-gray-500">{rotulo}</dt><dd>{valor}</dd></div> : null;

  return <Janela titulo={`Lançamento nº ${l.numero}`} aoFechar={aoFechar} larga>
    <dl className="mt-4 text-sm">
      {linha("Tipo", TIPOS_LANCAMENTO[l.tipo])}{linha("Data", dataBR(l.data))}{linha("Descrição", l.descricao)}
      {linha("Valor", <strong className={l.tipo === "receita" ? "text-[#2b6038]" : "text-[#9a2f2f]"}>{moeda(l.valor)}</strong>)}
      {linha("Categoria", l.categoria)}{linha("Parceiro", l.parceiro)}{linha("Campanha", l.campanha)}{linha("Conta", l.conta)}{linha("Documento", l.documento)}{linha("Observação", l.observacao)}
      {linha("Origem", ORIGEM[l.origem])}{linha("Registrado por", `${l.registrado_por ?? "—"} em ${new Date(l.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`)}
    </dl>
    {l.origem === "estorno" && <p className="mt-3 rounded-xl bg-[#f3eef9] p-3 text-sm text-[#4b3b73]">Estorno do lançamento nº {l.estorno_de_numero}. Motivo: {l.motivo_estorno}</p>}
    {l.estorno && <p className="mt-3 rounded-xl bg-[#f0ede8] p-3 text-sm text-gray-700">Estornado em {dataBR(l.estorno.data)} pelo lançamento nº {l.estorno.numero}. Motivo: {l.estorno.motivo}</p>}
    <h3 className="mt-5 font-semibold">Rateio</h3>
    <table className="mt-2 w-full text-left text-sm"><thead className="text-xs text-gray-500"><tr><th className="py-1.5">Projeto</th><th className="py-1.5">Centro de custo</th><th className="py-1.5 text-right">Percentual</th><th className="py-1.5 text-right">Valor</th></tr></thead>
      <tbody>{l.rateios.map((r, i) => <tr key={i} className="border-t border-[#f0ede8]"><td className="py-2">{r.projeto}</td><td className="py-2">{r.centro_custo ?? "—"}</td><td className="py-2 text-right">{percentualTexto(r.percentual)}</td><td className="py-2 text-right">{moeda(r.valor)}</td></tr>)}</tbody></table>
    <h3 className="mt-5 font-semibold">Comprovantes</h3>
    {l.comprovantes.length ? <ul className="mt-2 divide-y divide-[#f0ede8] text-sm">{l.comprovantes.map((c) => <li key={c.id} className="flex items-center justify-between gap-3 py-2">
      <span className="truncate">{c.nome || c.caminho.split("/").pop()}</span>
      <BotaoIcone rotulo="Baixar comprovante" icone={<Download size={16} />} aoClicar={() => void baixar(c)} /></li>)}</ul>
      : <p className="mt-2 text-sm text-gray-500">Nenhum comprovante anexado. Use “Anexar comprovante” na lista.</p>}
    <div className="form-acoes"><button className="btn btn-secundario" onClick={aoFechar}>Fechar</button></div>
  </Janela>;
}
