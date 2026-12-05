"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ClipboardList, FileSpreadsheet, ListTree } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { dataBR, hojeISO } from "../atividades/util";
import {
  ORIGENS_ESTOQUE, ajustarLoteEstoque, buscarPessoasTurma, registrarEntradaEstoque, registrarSaidaEstoque,
  type DestinoEstoque, type ItemEstoque, type LoteEstoque, type ParceiroResumo, type SaldosEstoque,
} from "../../src/supabase";
import { BuscaParceiro } from "../parceiros/busca-parceiro";
import { SeletorCampanha } from "../captacao/seletor-campanha";
import { paraNumero } from "../financeiro/comum";
import { Janela, diasAte, qtd } from "./comum";
import { baixarXlsx } from "../../src/exportacao";

type Acao = { tipo: "entrada" | "saida" | "lotes"; item: ItemEstoque } | null;

export function Saldo({ saldos, destinos, gestao, token, aoMudar }: {
  saldos: SaldosEstoque | null; destinos: DestinoEstoque[]; gestao: boolean; token: string; aoMudar: () => Promise<void>;
}) {
  const [acao, setAcao] = useState<Acao>(null);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  const [aviso, setAviso] = useState("");
  const [erroExportar, setErroExportar] = useState("");

  if (!saldos) return <p className="text-sm text-gray-500">Carregando…</p>;
  const { itens, hoje, dias_alerta } = saldos;
  const vencidos = itens.filter((i) => i.vencido > 0);
  const aVencer = itens.filter((i) => i.a_vencer > 0);
  const abaixo = itens.filter((i) => i.estoque_minimo !== null && i.saldo < Number(i.estoque_minimo));
  const categorias = [...new Set(itens.map((i) => i.categoria))];
  const visiveis = itens.filter((i) => (!categoria || i.categoria === categoria) && (!busca.trim() || i.nome.toLowerCase().includes(busca.trim().toLowerCase())));
  const concluir = async (mensagem: string) => { setAcao(null); setAviso(mensagem); await aoMudar(); };

  async function exportarSaldo() {
    setAviso(""); setErroExportar("");
    try {
      await baixarXlsx(`saldo-estoque-${hoje}`, [
        {
          nome: "Saldo",
          colunas: [
            { titulo: "Item", chave: "nome", largura: 30 }, { titulo: "Categoria", chave: "categoria", largura: 20 }, { titulo: "Unidade", chave: "unidade" },
            { titulo: "Saldo", chave: "saldo", tipo: "numero" }, { titulo: "Estoque mínimo", chave: "estoque_minimo", tipo: "numero" }, { titulo: "Abaixo do mínimo", chave: "abaixo" },
            { titulo: "Perecível", chave: "perecivel_texto" }, { titulo: "Próxima validade", chave: "proxima_validade", tipo: "data", largura: 14 },
            { titulo: "Quantidade vencida", chave: "vencido", tipo: "numero" }, { titulo: `Vence em até ${dias_alerta} dias`, chave: "a_vencer", tipo: "numero" },
            { titulo: "Lotes", chave: "qtd_lotes", tipo: "numero" }, { titulo: "Situação do item", chave: "ativo_texto" },
          ],
          linhas: visiveis.map((i) => ({ ...i, abaixo: i.estoque_minimo !== null && i.saldo < Number(i.estoque_minimo) ? "Sim" : "", perecivel_texto: i.perecivel ? "Sim" : "Não",
            qtd_lotes: i.lotes.length, ativo_texto: i.ativo ? "Ativo" : "Desativado" })),
        },
        {
          nome: "Lotes",
          colunas: [{ titulo: "Item", chave: "item", largura: 30 }, { titulo: "Unidade", chave: "unidade" }, { titulo: "Validade", chave: "validade", tipo: "data", largura: 12 }, { titulo: "Saldo do lote", chave: "saldo", tipo: "numero" }, { titulo: "Entrada", chave: "entrada", tipo: "data", largura: 12 }],
          linhas: visiveis.flatMap((i) => i.lotes.map((l) => ({ item: i.nome, unidade: i.unidade, validade: l.validade, saldo: l.saldo, entrada: l.entrada }))),
        },
      ], { titulo: "Instituto de Ação Social Renascer · Saldo do estoque", filtros: [`Posição em ${dataBR(hoje)}`, `Categoria: ${categoria || "todas"}`, ...(busca.trim() ? [`Busca: ${busca.trim()}`] : [])] });
    } catch (e) { setErroExportar((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  return <section>
    <div className="grid gap-3 sm:grid-cols-3">
      <article className={`rounded-2xl border p-4 ${vencidos.length ? "border-[#e8b4b4] bg-[#fdf0f0]" : "border-[#eee9e2] bg-white"}`}>
        <p className="text-sm text-gray-600">Itens com lote vencido</p><p className="mt-1 text-2xl font-semibold">{vencidos.length}</p>
        {vencidos.length > 0 && <p className="mt-1 text-xs text-[#9a2f2f]">{vencidos.map((i) => i.nome).join(", ")}</p>}</article>
      <article className={`rounded-2xl border p-4 ${aVencer.length ? "border-[#e6d28a] bg-[#fbf4dc]" : "border-[#eee9e2] bg-white"}`}>
        <p className="text-sm text-gray-600">Vencem em até {dias_alerta} dias</p><p className="mt-1 text-2xl font-semibold">{aVencer.length}</p>
        {aVencer.length > 0 && <p className="mt-1 text-xs text-[#6d5514]">{aVencer.map((i) => i.nome).join(", ")}</p>}</article>
      <article className={`rounded-2xl border p-4 ${abaixo.length ? "border-[#d9d0ea] bg-[#f6f3fa]" : "border-[#eee9e2] bg-white"}`}>
        <p className="text-sm text-gray-600">Abaixo do estoque mínimo</p><p className="mt-1 text-2xl font-semibold">{abaixo.length}</p>
        {abaixo.length > 0 && <p className="mt-1 text-xs text-[#4b3b73]">{abaixo.map((i) => i.nome).join(", ")}</p>}</article>
    </div>

    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <div className="mt-5 flex flex-wrap items-end gap-3">
      <label className="min-w-64 flex-1 text-sm">Buscar item<input value={busca} placeholder="Nome do item" onChange={(e) => setBusca(e.target.value)} /></label>
      <label className="w-56 text-sm">Categoria<select value={categoria} onChange={(e) => setCategoria(e.target.value)}><option value="">Todas</option>{categorias.map((c) => <option key={c}>{c}</option>)}</select></label>
      <button className="btn btn-secundario" disabled={!visiveis.length} onClick={() => void exportarSaldo()}><FileSpreadsheet size={15} />Exportar saldo</button>
    </div>
    <Erro texto={erroExportar} />

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Item</th><th className="p-4">Saldo</th><th className="p-4">Validade</th><th className="p-4">Lotes</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {visiveis.map((i) => {
            const minimo = i.estoque_minimo !== null && i.saldo < Number(i.estoque_minimo);
            return <tr key={i.id} className="border-t border-[#f0ede8]">
              <td className="p-4"><span className="font-medium">{i.nome}</span>{!i.ativo && <span className="ml-2 text-xs text-gray-400">desativado</span>}<span className="block text-xs text-gray-500">{i.categoria}</span></td>
              <td className="p-4"><span className="font-medium">{qtd(i.saldo)}</span> {i.unidade}{minimo && <span className="block text-xs text-[#4b3b73]">mínimo {qtd(i.estoque_minimo)}</span>}</td>
              <td className="p-4">{!i.perecivel ? <span className="text-gray-400">Sem validade</span> : <>
                {i.vencido > 0 && <span className="mr-2 rounded-full bg-[#fbebeb] px-2 py-0.5 text-xs text-[#9a2f2f]">{qtd(i.vencido)} vencido</span>}
                {i.proxima_validade ? <span className={diasAte(i.proxima_validade, hoje) <= dias_alerta ? "text-[#8a6a10]" : ""}>{dataBR(i.proxima_validade)} <span className="text-xs text-gray-500">({diasAte(i.proxima_validade, hoje)} dias)</span></span> : i.vencido > 0 ? null : <span className="text-gray-400">—</span>}
              </>}</td>
              <td className="p-4">{i.lotes.length}</td>
              <td className="p-3"><div className="flex items-center gap-0.5">
                {i.ativo && <BotaoIcone rotulo="Registrar entrada" icone={<ArrowDownToLine size={16} />} tom="sucesso" aoClicar={() => { setAviso(""); setAcao({ tipo: "entrada", item: i }); }} />}
                <BotaoIcone rotulo="Registrar saída" icone={<ArrowUpFromLine size={16} />} desabilitado={i.saldo <= 0} aoClicar={() => { setAviso(""); setAcao({ tipo: "saida", item: i }); }} />
                <BotaoIcone rotulo={gestao ? "Lotes e conferência" : "Lotes"} icone={gestao ? <ClipboardList size={16} /> : <ListTree size={16} />} desabilitado={!i.lotes.length} aoClicar={() => setAcao({ tipo: "lotes", item: i })} />
              </div></td>
            </tr>;
          })}
          {!visiveis.length && <tr><td colSpan={5} className="p-10 text-center text-gray-500">{itens.length ? "Nenhum item neste filtro." : gestao ? "Nenhum item cadastrado. Cadastre em “Itens, categorias e destinos”." : "Nenhum item cadastrado. Peça à coordenação para cadastrar os itens."}</td></tr>}
        </tbody>
      </table>
    </div>

    {acao?.tipo === "entrada" && <Entrada item={acao.item} token={token} aoFechar={() => setAcao(null)} aoSalvar={concluir} />}
    {acao?.tipo === "saida" && <Saida item={acao.item} hoje={hoje} destinos={destinos.filter((d) => d.ativo)} token={token} aoFechar={() => setAcao(null)} aoSalvar={concluir} />}
    {acao?.tipo === "lotes" && <Lotes item={acao.item} hoje={hoje} gestao={gestao} token={token} aoFechar={() => setAcao(null)} aoSalvar={concluir} />}
  </section>;
}

function Erro({ texto }: { texto: string }) {
  return texto ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{texto}</p> : null;
}

function Entrada({ item, token, aoFechar, aoSalvar }: { item: ItemEstoque; token: string; aoFechar: () => void; aoSalvar: (m: string) => Promise<void> }) {
  const [quantidade, setQuantidade] = useState("");
  const [validade, setValidade] = useState("");
  const [data, setData] = useState(hojeISO());
  const [origem, setOrigem] = useState("pessoa");
  const [doador, setDoador] = useState("");
  const [parceiro, setParceiro] = useState<ParceiroResumo | null>(null);
  const [observacao, setObservacao] = useState("");
  const [campanhaId, setCampanhaId] = useState("");
  const [valorEstimado, setValorEstimado] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  // Ao escolher um parceiro cadastrado, a origem acompanha o tipo dele (empresa ou pessoa física).
  const escolherParceiro = (p: ParceiroResumo | null) => {
    setParceiro(p);
    if (p && (p.tipo === "empresa" || p.tipo === "pessoa")) setOrigem(p.tipo);
  };

  async function salvar() {
    const q = Number(quantidade.replace(",", "."));
    if (!(q > 0)) return setErro("Informe uma quantidade maior que zero.");
    if (item.perecivel && !validade) return setErro("Informe a validade: este item é perecível.");
    const estimado = campanhaId && valorEstimado.trim() ? paraNumero(valorEstimado) : null;
    if (estimado !== null && Number.isNaN(estimado)) return setErro("Valor estimado inválido. Use, por exemplo, 150,00.");
    if (estimado !== null && estimado < 0) return setErro("O valor estimado não pode ser negativo.");
    setSalvando(true); setErro("");
    try {
      await registrarEntradaEstoque({ itemId: item.id, quantidade: q, validade: item.perecivel ? validade : null, data, origem, doador: parceiro ? "" : doador, observacao, parceiroId: parceiro?.id ?? null, campanhaId: campanhaId || null, valorEstimado: estimado }, token);
      await aoSalvar(`Entrada registrada: ${qtd(q)} ${item.unidade} de ${item.nome}.`);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo={`Entrada · ${item.nome}`} aoFechar={aoFechar}>
    <div className="form-grade mt-5 sm:grid-cols-2">
      <label className="text-sm">Quantidade ({item.unidade})<input inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} placeholder="Ex.: 10" /></label>
      <label className="text-sm">Data da entrada<input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></label>
      {item.perecivel && <label className="text-sm">Validade<input type="date" value={validade} onChange={(e) => setValidade(e.target.value)} /></label>}
      <label className="text-sm">Origem<select value={origem} onChange={(e) => setOrigem(e.target.value)}>{Object.entries(ORIGENS_ESTOQUE).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <div className="sm:col-span-2"><BuscaParceiro token={token} valor={parceiro} aoMudar={escolherParceiro} rotulo="Parceiro cadastrado" prefixo={origem === "compra" ? "Fornecedor" : "Doador"} /></div>
      {!parceiro && <label className="text-sm sm:col-span-2">{origem === "compra" ? "Fornecedor" : "Doador"} <span className="text-gray-400">(opcional, se não for cadastrado)</span><input value={doador} maxLength={140} onChange={(e) => setDoador(e.target.value)} placeholder={origem === "campanha" ? "Ex.: Campanha de Páscoa" : "Nome de quem doou"} /></label>}
      <SeletorCampanha token={token} valor={campanhaId} aoMudar={(id) => { setCampanhaId(id); if (!id) setValorEstimado(""); }} />
      {campanhaId && <label className="text-sm">Valor estimado (R$, opcional)<input inputMode="decimal" value={valorEstimado} placeholder="Ex.: 150,00" onChange={(e) => setValorEstimado(e.target.value)} />
        <span className="mt-1 block text-xs text-gray-500">Usado só no painel de captação.</span></label>}
      <label className="text-sm sm:col-span-2">Observação <span className="text-gray-400">(opcional)</span><input value={observacao} maxLength={300} onChange={(e) => setObservacao(e.target.value)} /></label>
    </div>
    <Erro texto={erro} />
    <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Registrar entrada"}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
  </Janela>;
}

function Saida({ item, hoje, destinos, token, aoFechar, aoSalvar }: {
  item: ItemEstoque; hoje: string; destinos: DestinoEstoque[]; token: string; aoFechar: () => void; aoSalvar: (m: string) => Promise<void>;
}) {
  const [quantidade, setQuantidade] = useState("");
  const [destinoId, setDestinoId] = useState("");
  const [data, setData] = useState(hojeISO());
  const [loteId, setLoteId] = useState("");
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const [observacao, setObservacao] = useState("");
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<{ id: string; nome_completo: string; data_nascimento: string }[]>([]);
  const [pessoa, setPessoa] = useState<{ id: string; nome: string } | null>(null);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const destino = destinos.find((d) => d.id === destinoId);
  const descarte = destino?.tipo === "descarte";
  const lotesUsaveis = useMemo(() => item.lotes.filter((l) => descarte || !l.validade || l.validade >= hoje), [item.lotes, descarte, hoje]);
  const disponivel = lotesUsaveis.reduce((s, l) => s + Number(l.saldo), 0);

  useEffect(() => {
    if (destino?.tipo !== "familia" || busca.trim().length < 2) { setResultados([]); return; }
    const espera = setTimeout(() => { buscarPessoasTurma(busca, token).then(setResultados).catch(() => setResultados([])); }, 300);
    return () => clearTimeout(espera);
  }, [busca, destino?.tipo, token]);

  async function salvar() {
    const q = Number(quantidade.replace(",", "."));
    if (!(q > 0)) return setErro("Informe uma quantidade maior que zero.");
    if (!destino) return setErro("Escolha o destino.");
    if (descarte && !motivo.trim()) return setErro("Informe o motivo do descarte.");
    const v = valor.trim() ? Number(valor.replace(",", ".")) : null;
    if (v !== null && !(v >= 0)) return setErro("Valor inválido.");
    setSalvando(true); setErro("");
    try {
      await registrarSaidaEstoque({ itemId: item.id, quantidade: q, destinoId, data, loteId: loteId || null, pessoaId: destino.tipo === "familia" ? pessoa?.id ?? null : null, valor: destino.tipo === "bazar" ? v : null, motivo, observacao }, token);
      await aoSalvar(`Saída registrada: ${qtd(q)} ${item.unidade} de ${item.nome} · ${destino.nome}.`);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo={`Saída · ${item.nome}`} aoFechar={aoFechar}>
    <p className="mt-1 text-sm text-gray-500">Disponível para este destino: <strong>{qtd(disponivel)} {item.unidade}</strong>{item.vencido > 0 && !descarte ? " (lotes vencidos só saem como descarte)" : ""}</p>
    <div className="form-grade mt-5 sm:grid-cols-2">
      <label className="text-sm">Destino<select value={destinoId} onChange={(e) => { setDestinoId(e.target.value); setLoteId(""); }}><option value="">Selecione</option>{destinos.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</select></label>
      <label className="text-sm">Quantidade ({item.unidade})<input inputMode="decimal" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} placeholder="Ex.: 2" /></label>
      <label className="text-sm">Data da saída<input type="date" value={data} max={hojeISO()} onChange={(e) => setData(e.target.value)} /></label>
      {item.perecivel && <label className="text-sm">Lote<select value={loteId} onChange={(e) => setLoteId(e.target.value)}><option value="">Automático (vence primeiro)</option>
        {lotesUsaveis.map((l) => <option key={l.id} value={l.id}>{l.validade ? `Validade ${dataBR(l.validade)}` : "Sem validade"} · {qtd(l.saldo)} {item.unidade}</option>)}</select></label>}
      {destino?.tipo === "familia" && <div className="sm:col-span-2">
        {pessoa ? <p className="text-sm">Pessoa: <strong>{pessoa.nome}</strong> <button type="button" className="btn btn-link" onClick={() => setPessoa(null)}>trocar</button></p> : <>
          <label className="block text-sm">Pessoa do cadastro <span className="text-gray-400">(opcional)</span><input value={busca} placeholder="Digite ao menos 2 letras do nome" onChange={(e) => setBusca(e.target.value)} /></label>
          {resultados.length > 0 && <ul className="mt-2 max-h-40 divide-y divide-[#f0ede8] overflow-y-auto rounded-xl border border-[#eee9e2]">{resultados.map((r) =>
            <li key={r.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-[#faf9f7]" onClick={() => { setPessoa({ id: r.id, nome: r.nome_completo }); setBusca(""); }}>{r.nome_completo} <span className="text-xs text-gray-500">{dataBR(r.data_nascimento)}</span></button></li>)}</ul>}
        </>}
      </div>}
      {destino?.tipo === "bazar" && <label className="text-sm">Valor arrecadado (R$) <span className="text-gray-400">(opcional)</span><input inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ex.: 25,00" /></label>}
      {descarte && <label className="text-sm sm:col-span-2">Motivo do descarte<input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: vencido, avariado, contaminado" /></label>}
      <label className="text-sm sm:col-span-2">Observação <span className="text-gray-400">(opcional)</span><input value={observacao} maxLength={300} onChange={(e) => setObservacao(e.target.value)} /></label>
    </div>
    <Erro texto={erro} />
    <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : "Registrar saída"}</button>
      <button className="btn btn-secundario" disabled={salvando} onClick={aoFechar}>Cancelar</button></div>
  </Janela>;
}

function Lotes({ item, hoje, gestao, token, aoFechar, aoSalvar }: {
  item: ItemEstoque; hoje: string; gestao: boolean; token: string; aoFechar: () => void; aoSalvar: (m: string) => Promise<void>;
}) {
  const [conferindo, setConferindo] = useState<LoteEstoque | null>(null);
  const [contado, setContado] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function ajustar() {
    if (!conferindo) return;
    const c = Number(contado.replace(",", "."));
    if (contado.trim() === "" || !(c >= 0)) return setErro("Informe a quantidade contada (zero ou mais).");
    if (!justificativa.trim()) return setErro("Informe a justificativa do ajuste.");
    setSalvando(true); setErro("");
    try {
      const dif = await ajustarLoteEstoque(conferindo.id, c, justificativa, token);
      await aoSalvar(Number(dif) === 0 ? "Conferido: o saldo já estava correto." : `Saldo ajustado em ${Number(dif) > 0 ? "+" : ""}${qtd(Number(dif))} ${item.unidade}.`);
    } catch (e) { setErro((e as Error).message); setSalvando(false); }
  }

  return <Janela titulo={`Lotes · ${item.nome}`} aoFechar={aoFechar}>
    <ul className="mt-4 divide-y divide-[#f0ede8] text-sm">{item.lotes.map((l) => {
      const vencido = !!l.validade && l.validade < hoje;
      return <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <span><strong>{qtd(l.saldo)} {item.unidade}</strong> · {l.validade ? <span className={vencido ? "text-[#9a2f2f]" : ""}>validade {dataBR(l.validade)}{vencido ? " (vencido)" : ""}</span> : "sem validade"}
          <span className="block text-xs text-gray-500">entrada em {dataBR(l.entrada)}</span></span>
        {gestao && <button className="btn btn-secundario" onClick={() => { setConferindo(l); setContado(String(l.saldo)); setJustificativa(""); setErro(""); }}>Conferir</button>}
      </li>;
    })}</ul>
    {conferindo && <div className="mt-4 rounded-xl border border-[#d9d0ea] p-4">
      <p className="text-sm font-medium">Conferência física do lote {conferindo.validade ? `com validade ${dataBR(conferindo.validade)}` : "sem validade"}</p>
      <div className="form-grade mt-3 sm:grid-cols-2">
        <label className="text-sm">Quantidade contada ({item.unidade})<input inputMode="decimal" value={contado} onChange={(e) => setContado(e.target.value)} /></label>
        <label className="text-sm">Justificativa<input value={justificativa} maxLength={200} onChange={(e) => setJustificativa(e.target.value)} placeholder="Ex.: contagem de novembro" /></label>
      </div>
      <Erro texto={erro} />
      <div className="form-acoes"><button className="btn btn-primario" disabled={salvando} onClick={() => void ajustar()}>{salvando ? "Salvando…" : "Ajustar saldo"}</button>
        <button className="btn btn-secundario" onClick={() => setConferindo(null)}>Cancelar</button></div>
    </div>}
    {!conferindo && <div className="form-acoes"><button className="btn btn-secundario" onClick={aoFechar}>Fechar</button></div>}
  </Janela>;
}
