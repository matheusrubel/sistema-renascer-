"use client";

import { useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { dataBR, escapar } from "../atividades/util";
import {
  MOTIVOS_BAIXA, ORIGENS_BEM, SITUACOES_BEM, TIPOS_MOV_BEM, baixarDocumentoBem, numeroBem, obterBem,
  type BemDetalhe, type MovimentacaoBem,
} from "../../src/supabase";
import { abrirImpressao } from "../../src/exportacao";
import { Janela, moeda } from "../estoque/comum";
import { SeloSituacao, diasTexto } from "./comum";

/** Texto do que mudou em cada movimentação (usado na tela e na impressão). */
export function resumoMovimentacao(m: MovimentacaoBem): string {
  switch (m.tipo) {
    case "entrada": return `Entrada em ${m.localizacao_para ?? "—"} (${m.situacao_para ? SITUACOES_BEM[m.situacao_para].toLowerCase() : "—"})`;
    case "transferencia": return `De ${m.localizacao_de ?? "—"} para ${m.localizacao_para ?? "—"}`;
    case "situacao": return `De ${m.situacao_de ? SITUACOES_BEM[m.situacao_de].toLowerCase() : "—"} para ${m.situacao_para ? SITUACOES_BEM[m.situacao_para].toLowerCase() : "—"}`;
    case "baixa": return `Baixa por ${m.motivo_baixa ? MOTIVOS_BAIXA[m.motivo_baixa].toLowerCase() : "—"}`;
    case "reativacao": return `Reativado em ${m.localizacao_para ?? "—"} (${m.situacao_para ? SITUACOES_BEM[m.situacao_para].toLowerCase() : "—"})`;
  }
}

/** Ficha do bem: dados, linha do tempo, tempo no Instituto e por local, documentos e conferências. */
export function FichaBem({ bemId, token, aoFechar }: { bemId: string; token: string; aoFechar: () => void }) {
  const [ficha, setFicha] = useState<BemDetalhe | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    obterBem(bemId, token).then((f) => { if (ativo) setFicha(f); }).catch((e) => { if (ativo) setErro((e as Error).message); });
    return () => { ativo = false; };
  }, [bemId, token]);

  async function baixar(d: BemDetalhe["documentos"][number]) {
    setErro("");
    try {
      const blob = await baixarDocumentoBem(d.caminho, token);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = url; a.download = d.nome || d.caminho.split("/").pop() || "documento";
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setErro((e as Error).message); }
  }

  function dadosDoBem(f: BemDetalhe): [string, string][] {
    const b = f.bem;
    return ([
      ["Descrição", b.descricao], ["Categoria", b.categoria], ["Origem", ORIGENS_BEM[b.origem]], ["Projeto", b.projeto ?? ""], ["Parceiro doador", b.parceiro ?? ""],
      ["Despesa da compra", b.lancamento_numero ? `Lançamento nº ${b.lancamento_numero}` : ""], ["Valor de referência", moeda(b.valor_referencia)],
      ["Nº da NF/documento", b.documento_numero ?? ""], ["Data de entrada", dataBR(b.data_entrada)], ["Localização", b.localizacao],
      ["Situação", SITUACOES_BEM[b.situacao]], ["Baixa", b.data_baixa ? `${dataBR(b.data_baixa)} · ${b.motivo_baixa ? MOTIVOS_BAIXA[b.motivo_baixa] : ""}` : ""],
      ["Responsável", b.responsavel ?? ""], ["Observação", b.observacao ?? ""], ["Cadastrado por", b.criado_por ?? ""],
    ] as [string, string][]).filter(([, v]) => v);
  }

  function imprimir() {
    if (!ficha) return;
    const b = ficha.bem;
    const dadosHtml = dadosDoBem(ficha).map(([r, v]) => `<tr><th style="width:180px">${escapar(r)}</th><td>${escapar(v)}</td></tr>`).join("");
    const movs = ficha.movimentacoes.map((m) => `<tr><td>${escapar(dataBR(m.data))}</td><td>${escapar(TIPOS_MOV_BEM[m.tipo])}</td><td>${escapar(resumoMovimentacao(m))}</td><td>${escapar(m.motivo ?? "")}</td><td>${escapar(m.responsavel ?? "")}</td><td>${escapar(m.registrado_por ?? "")}</td></tr>`).join("");
    const locais = ficha.permanencia_por_local.map((p) => `<tr><td>${escapar(p.localizacao)}</td><td class="num">${escapar(diasTexto(p.dias))}</td></tr>`).join("");
    const confs = ficha.conferencias.map((c) => `<tr><td>${escapar(dataBR(c.data))}</td><td>${escapar(c.localizacao)}</td><td>${c.encontrado ? "Encontrado" : "Não encontrado"}</td><td>${escapar(c.observacao ?? "")}</td></tr>`).join("");
    const ok = abrirImpressao(`Ficha do bem ${numeroBem(b.numero)}`, `<h1>Instituto de Ação Social Renascer · Ficha do bem ${escapar(numeroBem(b.numero))}</h1>
<p class="meta">Tempo no Instituto: ${escapar(diasTexto(b.permanencia_dias))}</p>
<table>${dadosHtml}</table>
<h2>Movimentações</h2><table><thead><tr><th>Data</th><th>Tipo</th><th>O que mudou</th><th>Motivo</th><th>Responsável</th><th>Registrado por</th></tr></thead><tbody>${movs}</tbody></table>
<h2>Tempo por local</h2>${locais ? `<table><thead><tr><th>Local</th><th class="num">Dias</th></tr></thead><tbody>${locais}</tbody></table>` : "<p>Sem dados.</p>"}
<h2>Conferências</h2>${confs ? `<table><thead><tr><th>Data</th><th>Local</th><th>Resultado</th><th>Observação</th></tr></thead><tbody>${confs}</tbody></table>` : "<p>Nenhuma conferência registrada.</p>"}`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  return <Janela titulo={ficha ? `Ficha do bem ${numeroBem(ficha.bem.numero)}` : "Ficha do bem"} aoFechar={aoFechar} larga>
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {!ficha && !erro && <p className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {ficha && <>
      <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
        <SeloSituacao situacao={ficha.bem.situacao} />
        <strong>Tempo no Instituto: {diasTexto(ficha.bem.permanencia_dias)}</strong>
      </div>
      <dl className="mt-4 text-sm">{dadosDoBem(ficha).map(([r, v]) => <div key={r} className="flex gap-3 py-1"><dt className="w-40 shrink-0 text-gray-500">{r}</dt><dd>{v}</dd></div>)}</dl>

      <h3 className="mt-5 font-semibold">Tempo por local</h3>
      {ficha.permanencia_por_local.length ? <ul className="mt-2 divide-y divide-[#f0ede8] text-sm">{ficha.permanencia_por_local.map((p) => <li key={p.localizacao_id} className="flex justify-between gap-3 py-1.5">
        <span>{p.localizacao} <span className="text-xs text-gray-500">({p.periodos.map((x) => `${dataBR(x.de)} a ${dataBR(x.ate)}`).join("; ")})</span></span><strong className="whitespace-nowrap font-medium">{diasTexto(p.dias)}</strong></li>)}</ul>
        : <p className="mt-2 text-sm text-gray-500">Sem dados.</p>}

      <h3 className="mt-5 font-semibold">Linha do tempo</h3>
      <ol className="mt-2 space-y-2">{ficha.movimentacoes.map((m) => <li key={m.id} className="rounded-xl border border-[#eee9e2] p-3 text-sm">
        <p className="font-medium">{dataBR(m.data)} · {TIPOS_MOV_BEM[m.tipo]} <span className="font-normal text-gray-600">· {resumoMovimentacao(m)}</span></p>
        {m.motivo && <p className="mt-1 text-gray-700">Motivo: {m.motivo}</p>}
        <p className="mt-1 text-xs text-gray-500">{m.responsavel ? `Responsável: ${m.responsavel} · ` : ""}Registrado por {m.registrado_por ?? "—"}</p>
      </li>)}</ol>

      <h3 className="mt-5 font-semibold">Documentos</h3>
      {ficha.documentos.length ? <ul className="mt-2 divide-y divide-[#f0ede8] text-sm">{ficha.documentos.map((d) => <li key={d.id} className="flex items-center justify-between gap-3 py-2">
        <span className="truncate">{d.nome || d.caminho.split("/").pop()} <span className="text-xs text-gray-500">· {new Date(d.enviado_em).toLocaleDateString("pt-BR")}</span></span>
        <BotaoIcone rotulo="Baixar documento" icone={<Download size={16} />} aoClicar={() => void baixar(d)} /></li>)}</ul>
        : <p className="mt-2 text-sm text-gray-500">Nenhum documento anexado. Use “Anexar documento” na lista.</p>}

      <h3 className="mt-5 font-semibold">Conferências</h3>
      {ficha.conferencias.length ? <ul className="mt-2 divide-y divide-[#f0ede8] text-sm">{ficha.conferencias.map((c, i) => <li key={`${c.data}-${i}`} className="flex flex-wrap justify-between gap-2 py-1.5">
        <span>{dataBR(c.data)} · {c.localizacao}{c.observacao ? ` · ${c.observacao}` : ""}</span>
        <span className={c.encontrado ? "text-[#2b6038]" : "font-medium text-[#9a2f2f]"}>{c.encontrado ? "Encontrado" : "Não encontrado"}</span></li>)}</ul>
        : <p className="mt-2 text-sm text-gray-500">Nenhuma conferência registrada.</p>}
    </>}
    <div className="form-acoes">
      <button className="btn btn-secundario" disabled={!ficha} onClick={imprimir}><Printer size={15} />Imprimir ficha</button>
      <button className="btn btn-secundario" onClick={aoFechar}>Fechar</button>
    </div>
  </Janela>;
}
