"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Pencil, PhoneCall, Printer } from "lucide-react";
import { dataBR, escapar } from "../atividades/util";
import {
  ETAPAS_PROSPECCAO, TIPOS_CONTATO, TIPOS_DOACAO, TIPOS_PARCEIRO, historicoParceiro, obterParceiro,
  type DetalheParceiro, type HistoricoParceiro,
} from "../../src/supabase";
import { abrirImpressao } from "../../src/exportacao";
import { moeda, qtd } from "../estoque/comum";
import { RegistrarContato } from "./interacao";
import { SeloEtapa, mascararDocumento, mensagemDe } from "./comum";

/** Ficha do parceiro: dados, contatos, doações recebidas (estoque e, para a gestão, receitas) e interações. */
export function DetalheParceiroTela({ parceiroId, gestao, token, aoVoltar, aoEditar }: {
  parceiroId: string; gestao: boolean; token: string; aoVoltar: () => void; aoEditar: () => void;
}) {
  const [detalhe, setDetalhe] = useState<DetalheParceiro | null>(null);
  const [historico, setHistorico] = useState<HistoricoParceiro | null>(null);
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [contato, setContato] = useState(false);

  const carregarDetalhe = useCallback(async () => {
    try { setDetalhe(await obterParceiro(parceiroId, token)); }
    catch (e) { setErro(mensagemDe(e)); }
  }, [parceiroId, token]);
  useEffect(() => { void carregarDetalhe(); }, [carregarDetalhe]);

  useEffect(() => {
    let vivo = true;
    historicoParceiro(parceiroId, de, ate, token).then((h) => { if (vivo) setHistorico(h); }).catch((e) => { if (vivo) setErro(mensagemDe(e)); });
    return () => { vivo = false; };
  }, [parceiroId, de, ate, token]);

  if (!detalhe) return <section>
    <button className="btn btn-link mb-4" onClick={aoVoltar}><ArrowLeft size={16} />Voltar aos parceiros</button>
    {erro ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p> : <p className="text-sm text-gray-500">Carregando…</p>}
  </section>;

  const { parceiro: p, contatos, epocas, interacoes } = detalhe;
  const receitas = historico?.receitas ?? null;
  const periodo = de || ate ? `${de ? dataBR(de) : "início"} a ${ate ? dataBR(ate) : "hoje"}` : "todo o período";

  function imprimir() {
    const contatosHtml = contatos.map((c) => `<tr><td>${escapar(c.nome)}${c.principal ? " (principal)" : ""}</td><td>${escapar(c.cargo ?? "")}</td><td>${escapar(c.telefone ?? "")}</td><td>${escapar(c.email ?? "")}</td></tr>`).join("");
    const entradasHtml = (historico?.entradas ?? []).map((e) => `<tr><td>${escapar(dataBR(e.data))}</td><td>${escapar(e.item)}</td><td>${escapar(qtd(e.quantidade))} ${escapar(e.unidade)}</td><td>${escapar(e.observacao ?? "")}</td></tr>`).join("");
    const receitasHtml = receitas ? receitas.map((r) => `<tr><td>${escapar(dataBR(r.data))}</td><td>${r.numero}</td><td>${escapar(r.descricao)}${r.estornado ? " (estornado)" : ""}</td><td>${escapar(r.projeto ?? "")}</td><td class="num">${escapar(moeda(r.valor))}</td></tr>`).join("") : "";
    const interacoesHtml = interacoes.map((i) => `<tr><td>${escapar(dataBR(i.data))}</td><td>${escapar(TIPOS_CONTATO[i.tipo_contato] ?? i.tipo_contato)}</td><td>${escapar(i.resumo)}</td><td>${escapar(i.responsavel ?? "")}</td><td>${escapar(mudancaEtapa(i.etapa_antes, i.etapa_depois))}</td></tr>`).join("");
    const ok = abrirImpressao(`Ficha do parceiro · ${p.nome}`, `<h1>Instituto de Ação Social Renascer · Ficha do parceiro</h1>
<h2>${escapar(p.nome)}</h2>
<p>${escapar(TIPOS_PARCEIRO[p.tipo])}${p.documento ? ` · CPF/CNPJ ${escapar(mascararDocumento(p.documento))}` : ""}${p.ativo ? "" : " · desativado"}</p>
<p>${escapar([p.endereco, p.cidade].filter(Boolean).join(" · "))}</p>
<p>Tipos de doação: ${escapar(p.tipos_doacao.map((t) => TIPOS_DOACAO[t]).join(", ") || "—")} · Épocas: ${escapar(epocas.map((e) => e.nome).join(", ") || "—")}</p>
<p>Etapa: ${escapar(ETAPAS_PROSPECCAO[p.etapa])}${p.proximo_contato ? ` · Próximo contato: ${escapar(dataBR(p.proximo_contato))}` : ""}</p>
${p.observacoes ? `<p>Observações: ${escapar(p.observacoes)}</p>` : ""}
<h2>Contatos</h2>${contatos.length ? `<table><thead><tr><th>Nome</th><th>Cargo</th><th>Telefone</th><th>E-mail</th></tr></thead><tbody>${contatosHtml}</tbody></table>` : "<p>Nenhum contato.</p>"}
<h2>Doações recebidas · ${escapar(periodo)}</h2>
<p class="meta">${historico?.totais.entradas ?? 0} entrada(s) no estoque${receitas ? ` · Receitas líquidas ${escapar(moeda(historico?.totais.receitas_liquidas ?? 0))}` : ""}</p>
${entradasHtml ? `<table><thead><tr><th>Data</th><th>Item</th><th>Quantidade</th><th>Observação</th></tr></thead><tbody>${entradasHtml}</tbody></table>` : "<p>Nenhuma entrada no estoque.</p>"}
${receitas ? (receitasHtml ? `<table><thead><tr><th>Data</th><th>Nº</th><th>Descrição</th><th>Projeto</th><th class="num">Valor</th></tr></thead><tbody>${receitasHtml}</tbody></table>` : "<p>Nenhuma receita.</p>") : ""}
<h2>Interações</h2>${interacoesHtml ? `<table><thead><tr><th>Data</th><th>Tipo</th><th>Resumo</th><th>Responsável</th><th>Etapa</th></tr></thead><tbody>${interacoesHtml}</tbody></table>` : "<p>Nenhuma interação registrada.</p>"}`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  const cartao = "rounded-2xl border border-[#eee9e2] bg-white p-5";
  return <section className="space-y-5">
    <button className="btn btn-link" onClick={aoVoltar}><ArrowLeft size={16} />Voltar aos parceiros</button>
    {erro && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <article className={cartao}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{p.nome}{!p.ativo && <span className="ml-2 align-middle text-sm font-normal text-gray-400">desativado</span>}</h1>
          <p className="mt-1 text-sm text-gray-500">{TIPOS_PARCEIRO[p.tipo]}{p.documento ? ` · CPF/CNPJ ${mascararDocumento(p.documento)}` : ""}{p.cidade ? ` · ${p.cidade}` : ""}</p>
          {p.endereco && <p className="text-sm text-gray-500">{p.endereco}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {gestao && <button className="btn btn-secundario" onClick={aoEditar}><Pencil size={15} />Editar</button>}
          {gestao && <button className="btn btn-secundario" disabled={!p.ativo}
            title={p.ativo ? undefined : "Reative o parceiro para registrar contatos."}
            onClick={() => { setAviso(""); setContato(true); }}><PhoneCall size={15} />Registrar contato</button>}
          <button className="btn btn-secundario" onClick={imprimir}><Printer size={15} />Imprimir ficha do parceiro</button>
        </div>
      </div>
      <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-gray-500">Tipos de doação</dt><dd className="mt-1 flex flex-wrap gap-1">{p.tipos_doacao.length ? p.tipos_doacao.map((t) => <span key={t} className="rounded-full bg-[#f3eef9] px-2 py-0.5 text-xs text-[#4b3b73]">{TIPOS_DOACAO[t]}</span>) : "—"}</dd></div>
        <div><dt className="text-xs text-gray-500">Épocas</dt><dd className="mt-1">{epocas.map((e) => e.nome).join(", ") || "—"}</dd></div>
        <div><dt className="text-xs text-gray-500">Etapa da prospecção</dt><dd className="mt-1"><SeloEtapa etapa={p.etapa} />{p.proximo_contato && <span className="ml-2 text-gray-600">próximo contato em {dataBR(p.proximo_contato)}</span>}</dd></div>
        <div><dt className="text-xs text-gray-500">Responsável</dt><dd className="mt-1">{p.responsavel || "—"}</dd></div>
        {p.observacoes && <div className="sm:col-span-2"><dt className="text-xs text-gray-500">Observações</dt><dd className="mt-1 whitespace-pre-line">{p.observacoes}</dd></div>}
      </dl>
      <h2 className="mt-5 font-semibold">Contatos</h2>
      {contatos.length ? <ul className="mt-2 divide-y divide-[#f0ede8] text-sm">{contatos.map((c) => <li key={c.id} className="py-2">
        <span className="font-medium">{c.nome}</span>{c.principal && <span className="ml-2 rounded-full bg-[#e5f4e4] px-2 py-0.5 text-xs text-[#2b6038]">principal</span>}
        {c.cargo && <span className="text-gray-500"> · {c.cargo}</span>}
        <span className="block text-gray-600">{[c.telefone, c.email].filter(Boolean).join(" · ") || "Sem telefone ou e-mail"}</span></li>)}</ul>
        : <p className="mt-2 text-sm text-gray-500">Nenhum contato cadastrado.</p>}
    </article>

    <article className={cartao}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-lg font-semibold">Doações recebidas</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="w-40 text-sm">De<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="w-40 text-sm">Até<input type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} /></label>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl bg-[#faf9f7] p-3 text-sm"><p className="text-gray-600">Entradas no estoque</p><p className="mt-1 text-xl font-semibold" data-total-entradas>{historico?.totais.entradas ?? 0}</p></div>
        {receitas && <div className="rounded-xl bg-[#faf9f7] p-3 text-sm"><p className="text-gray-600">Receitas líquidas (após estornos)</p><p className="mt-1 text-xl font-semibold text-[#2b6038]" data-total-receitas>{moeda(historico?.totais.receitas_liquidas ?? 0)}</p></div>}
      </div>
      <h3 className="mt-5 font-semibold">Entradas no estoque</h3>
      <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm">
        <thead className="text-xs text-gray-500"><tr><th className="py-2">Data</th><th className="py-2">Item</th><th className="py-2">Quantidade</th><th className="py-2">Observação</th></tr></thead>
        <tbody>{(historico?.entradas ?? []).map((e) => <tr key={e.id} className="border-t border-[#f0ede8]"><td className="py-2">{dataBR(e.data)}</td><td className="py-2">{e.item}</td><td className="py-2">{qtd(e.quantidade)} {e.unidade}</td><td className="py-2 text-gray-600">{e.observacao || "—"}</td></tr>)}
          {historico && !historico.entradas.length && <tr><td colSpan={4} className="py-4 text-center text-gray-500">Nenhuma entrada no estoque neste período.</td></tr>}</tbody></table></div>
      {receitas && <>
        <h3 className="mt-5 font-semibold">Receitas no financeiro</h3>
        <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-gray-500"><tr><th className="py-2">Data</th><th className="py-2">Nº</th><th className="py-2">Descrição</th><th className="py-2">Projeto</th><th className="py-2 text-right">Valor</th></tr></thead>
          <tbody>{receitas.map((r) => <tr key={r.id} className="border-t border-[#f0ede8]"><td className="py-2">{dataBR(r.data)}</td><td className="py-2 text-gray-500">{r.numero}</td>
            <td className="py-2"><span className={r.estornado ? "line-through decoration-gray-400" : ""}>{r.descricao}</span>{r.estornado && <span className="ml-2 rounded-full bg-[#f0ede8] px-2 py-0.5 text-xs text-gray-600">estornado</span>}</td>
            <td className="py-2">{r.projeto || "—"}</td><td className={`py-2 text-right font-medium ${Number(r.valor) < 0 ? "text-[#9a2f2f]" : "text-[#2b6038]"}`}>{moeda(r.valor)}</td></tr>)}
            {!receitas.length && <tr><td colSpan={5} className="py-4 text-center text-gray-500">Nenhuma receita neste período.</td></tr>}</tbody></table></div>
      </>}
    </article>

    <article className={cartao}>
      <h2 className="text-lg font-semibold">Interações</h2>
      {interacoes.length ? <ol className="mt-3 space-y-3 border-l-2 border-[#e1dbea] pl-4">{interacoes.map((i) => <li key={i.id} className="text-sm">
        <p className="font-medium">{dataBR(i.data)} · {TIPOS_CONTATO[i.tipo_contato] ?? i.tipo_contato}<span className="font-normal text-gray-500"> · {i.responsavel || "—"}</span></p>
        <p className="mt-0.5 whitespace-pre-line text-gray-700">{i.resumo}</p>
        {(i.etapa_antes !== i.etapa_depois || i.proximo_contato) && <p className="mt-0.5 text-xs text-gray-500">{[mudancaEtapa(i.etapa_antes, i.etapa_depois), i.proximo_contato ? `próximo contato em ${dataBR(i.proximo_contato)}` : ""].filter(Boolean).join(" · ")}</p>}
      </li>)}</ol> : <p className="mt-2 text-sm text-gray-500">Nenhuma interação registrada.</p>}
    </article>

    {contato && <RegistrarContato parceiro={p} token={token} aoFechar={() => setContato(false)}
      aoSalvar={async (m) => { setContato(false); setAviso(m); await carregarDetalhe(); }} />}
  </section>;
}

function mudancaEtapa(antes: string | null, depois: string | null): string {
  if (!antes || !depois || antes === depois) return "";
  return `etapa: ${ETAPAS_PROSPECCAO[antes as keyof typeof ETAPAS_PROSPECCAO] ?? antes} → ${ETAPAS_PROSPECCAO[depois as keyof typeof ETAPAS_PROSPECCAO] ?? depois}`;
}
