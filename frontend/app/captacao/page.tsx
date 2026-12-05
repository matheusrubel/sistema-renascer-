"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileSpreadsheet, Printer } from "lucide-react";
import { AuthPanel } from "../auth-panel";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import { dataBR, escapar } from "../atividades/util";
import { PAPEIS_CAPTACAO, SITUACOES_CAMPANHA, captacaoPainel, obterSessao, type CampanhaPainel, type PainelCaptacao } from "../../src/supabase";
import { abrirImpressao, baixarXlsx } from "../../src/exportacao";
import { moeda } from "../estoque/comum";
import { CardCampanha, GraficoMetaArrecadado, percentualCampanha, prazoTexto } from "./painel";
import { CampanhaForm } from "./campanha-form";
import { DetalheCampanhaJanela } from "./detalhe";

const AVISO_VALIDACAO = "Módulo em validação com o Instituto: indicadores podem mudar.";
const ROTULOS_CAMPANHA: Record<string, string> = { nome: "Nome", descricao: "Descrição", meta: "Meta", inicio: "Início", fim: "Fim", responsavel: "Responsável", situacao: "Situação" };
const valoresHistorico = (campo: string, valor: unknown) =>
  campo === "situacao" && typeof valor === "string" ? SITUACOES_CAMPANHA[valor as keyof typeof SITUACOES_CAMPANHA] ?? valor
    : campo === "meta" && valor !== null && valor !== undefined ? moeda(Number(valor)) : null;

export default function CaptacaoPage() {
  const [sessao, setSessao] = useState<any>(null);
  const [verificada, setVerificada] = useState(false);
  const [situacao, setSituacao] = useState("");
  const [painel, setPainel] = useState<PainelCaptacao | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [form, setForm] = useState<{ campanha: CampanhaPainel | null } | null>(null);
  const [detalhe, setDetalhe] = useState<string | null>(null);
  const [historico, setHistorico] = useState<CampanhaPainel | null>(null);

  const token: string = sessao?.access_token;
  const papel: string = sessao?.perfil?.papel || "";
  const permitido = PAPEIS_CAPTACAO.includes(papel);

  useEffect(() => { setSessao(obterSessao()); setVerificada(true); }, []);

  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setErro("");
    try { const p = await captacaoPainel({ situacao }, token); if (n === requisicao.current) setPainel(p); }
    catch (e) { if (n === requisicao.current) setErro((e as Error).message); }
  }, [situacao, token]);
  useEffect(() => { if (token && permitido) void carregar(); }, [token, permitido, carregar]);

  const concluir = async (mensagem: string) => { setForm(null); setAviso(mensagem); await carregar(); };
  const campanhas = painel?.campanhas ?? [];
  const hoje = painel?.hoje ?? "";
  const filtroTexto = `Situação: ${situacao ? SITUACOES_CAMPANHA[situacao as keyof typeof SITUACOES_CAMPANHA] : "todas"}`;

  async function exportar() {
    setErro("");
    try {
      await baixarXlsx(`captacao-campanhas-${hoje}`, [
        {
          nome: "Campanhas",
          colunas: [
            { titulo: "Campanha", chave: "nome", largura: 32 }, { titulo: "Situação", chave: "situacao_texto" }, { titulo: "Início", chave: "inicio", tipo: "data", largura: 12 },
            { titulo: "Fim", chave: "fim", tipo: "data", largura: 12 }, { titulo: "Prazo", chave: "prazo", largura: 18 }, { titulo: "Responsável", chave: "responsavel", largura: 24 },
            { titulo: "Meta", chave: "meta", tipo: "moeda", largura: 14 }, { titulo: "Receitas", chave: "receitas", tipo: "moeda", largura: 14 },
            { titulo: "Itens (valor estimado)", chave: "itens_estimado", tipo: "moeda", largura: 18 }, { titulo: "Arrecadado", chave: "arrecadado", tipo: "moeda", largura: 14 },
            { titulo: "Percentual da meta", chave: "pct", tipo: "percentual", largura: 12 }, { titulo: "Doações", chave: "qtd_doacoes", tipo: "numero", largura: 10 },
          ],
          linhas: campanhas.map((c) => ({ ...c, situacao_texto: SITUACOES_CAMPANHA[c.situacao], prazo: prazoTexto(c, hoje), pct: Number(c.percentual) })),
        },
        {
          nome: "Doadores",
          colunas: [
            { titulo: "Campanha", chave: "campanha", largura: 32 }, { titulo: "Doador", chave: "doador", largura: 32 }, { titulo: "Doações", chave: "qtd", tipo: "numero", largura: 10 },
            { titulo: "Receitas", chave: "receitas", tipo: "moeda", largura: 14 }, { titulo: "Itens (valor estimado)", chave: "itens_estimado", tipo: "moeda", largura: 18 }, { titulo: "Total", chave: "total", tipo: "moeda", largura: 14 },
          ],
          linhas: campanhas.flatMap((c) => [
            ...c.doadores.map((d) => ({ campanha: c.nome, doador: d.parceiro, qtd: d.qtd, receitas: d.receitas, itens_estimado: d.itens_estimado, total: Number(d.receitas) + Number(d.itens_estimado) })),
            ...(c.sem_parceiro.qtd ? [{ campanha: c.nome, doador: "Sem parceiro cadastrado", qtd: c.sem_parceiro.qtd, receitas: null, itens_estimado: null, total: c.sem_parceiro.valor }] : []),
          ]),
        },
      ], { titulo: "Instituto de Ação Social Renascer · Captação de recursos", filtros: [filtroTexto], aviso: AVISO_VALIDACAO });
    } catch (e) { setErro((e as Error).message || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    const linhas = campanhas.map((c) => `<tr><td>${escapar(c.nome)}<br><small>${escapar(SITUACOES_CAMPANHA[c.situacao])} · ${escapar(dataBR(c.inicio))} a ${escapar(dataBR(c.fim))} · ${escapar(prazoTexto(c, hoje))}${c.responsavel ? ` · ${escapar(c.responsavel)}` : ""}</small></td>
<td class="num">${escapar(moeda(c.meta))}</td><td class="num">${escapar(moeda(c.receitas))}</td><td class="num">${escapar(moeda(c.itens_estimado))}</td><td class="num">${escapar(moeda(c.arrecadado))}</td><td class="num">${escapar(percentualCampanha(c.percentual))}</td></tr>`).join("");
    const doadores = campanhas.filter((c) => c.doadores.length || c.sem_parceiro.qtd).map((c) => `<h2>${escapar(c.nome)}</h2><table><thead><tr><th>Doador</th><th class="num">Doações</th><th class="num">Receitas</th><th class="num">Itens (valor estimado)</th></tr></thead><tbody>
${c.doadores.map((d) => `<tr><td>${escapar(d.parceiro)}</td><td class="num">${d.qtd}</td><td class="num">${escapar(moeda(d.receitas))}</td><td class="num">${escapar(moeda(d.itens_estimado))}</td></tr>`).join("")}
${c.sem_parceiro.qtd ? `<tr><td>Sem parceiro cadastrado</td><td class="num">${c.sem_parceiro.qtd}</td><td class="num" colspan="2">${escapar(moeda(c.sem_parceiro.valor))} (total)</td></tr>` : ""}</tbody></table>`).join("");
    const ok = abrirImpressao("Captação de recursos", `<h1>Instituto de Ação Social Renascer · Captação de recursos</h1>
<p class="meta">${escapar(AVISO_VALIDACAO)}</p><p class="meta">${escapar(filtroTexto)} · Emitido em ${escapar(dataBR(hoje))}</p>
<table><thead><tr><th>Campanha</th><th class="num">Meta</th><th class="num">Receitas</th><th class="num">Itens (estimado)</th><th class="num">Arrecadado</th><th class="num">%</th></tr></thead><tbody>${linhas}</tbody></table>
${doadores ? `<h2>Doadores por campanha</h2>${doadores}` : ""}`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  if (!verificada) return <main className="grid min-h-screen place-items-center text-sm text-[#817b89]">Carregando...</main>;
  if (!token) return <AuthPanel onLogin={() => setSessao(obterSessao())} />;
  if (!permitido) return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-semibold">Captação de recursos</h1>
    <p role="alert" className="mt-6 rounded-xl bg-white p-6 text-sm text-gray-600">Seu perfil não acessa a captação de recursos.</p></div></div>;

  const emEdicao = form?.campanha ?? null;
  return <div className="px-5 py-8 md:px-12"><div className="mx-auto max-w-6xl">
    <p role="note" className="sticky top-0 z-10 -mx-1 mb-5 rounded-xl border border-[#e6d28a] bg-[#fbf4dc] px-4 py-2.5 text-sm font-medium text-[#6d5514]">{AVISO_VALIDACAO}</p>
    <header className="mb-6 border-b border-[#e8e3dc] pb-5">
      <h1 className="text-3xl font-semibold">Captação de recursos</h1>
      <p className="mt-2 text-sm text-gray-500">Campanhas com meta e período. O arrecadado é calculado a partir das receitas do financeiro e do valor estimado das entradas de estoque ligadas à campanha.</p>
    </header>
    {erro && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mb-5 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <div className="flex flex-wrap items-end gap-3">
      <label className="w-48 text-sm">Situação<select value={situacao} onChange={(e) => setSituacao(e.target.value)}>
        <option value="">Todas</option>{Object.entries(SITUACOES_CAMPANHA).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <button className="btn btn-primario" onClick={() => { setAviso(""); setErro(""); setForm({ campanha: null }); }}>Nova campanha</button>
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!campanhas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!campanhas.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>

    {!painel && !erro && <p className="mt-6 text-sm text-gray-500">Carregando…</p>}
    {painel && !campanhas.length && <p className="mt-6 rounded-2xl border border-[#eee9e2] bg-white p-10 text-center text-sm text-gray-500">
      {situacao ? "Nenhuma campanha nesta situação." : "Nenhuma campanha cadastrada."}</p>}

    {campanhas.length > 0 && <>
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <article className="rounded-2xl border border-[#eee9e2] bg-white p-4"><p className="text-sm text-gray-600">Metas somadas</p><p className="mt-1 text-2xl font-semibold">{moeda(painel?.totais.meta)}</p>
          <p className="mt-1 text-xs text-gray-500">{painel?.totais.campanhas} campanha(s)</p></article>
        <article className="rounded-2xl border border-[#eee9e2] bg-white p-4"><p className="text-sm text-gray-600">Arrecadado</p><p className="mt-1 text-2xl font-semibold text-[#332652]">{moeda(painel?.totais.arrecadado)}</p>
          <p className="mt-1 text-xs text-gray-500">Receitas {moeda(painel?.totais.receitas)} · Itens {moeda(painel?.totais.itens_estimado)}</p></article>
        <article className="rounded-2xl border border-[#eee9e2] bg-white p-4"><p className="text-sm text-gray-600">Campanhas ativas</p><p className="mt-1 text-2xl font-semibold">{campanhas.filter((c) => c.situacao === "ativa").length}</p>
          <p className="mt-1 text-xs text-gray-500">{campanhas.filter((c) => c.situacao === "ativa" && Number(c.percentual) >= 100).length} com a meta alcançada</p></article>
      </div>
      <div className="mt-5"><GraficoMetaArrecadado campanhas={campanhas} /></div>
      <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {campanhas.map((c) => <CardCampanha key={c.id} c={c} hoje={hoje} aoVer={() => setDetalhe(c.id)}
          aoEditar={() => { setAviso(""); setForm({ campanha: c }); }} aoHistorico={() => setHistorico(c)} />)}
      </div>
    </>}

    {form && <CampanhaForm key={emEdicao?.id ?? "nova"} campanha={emEdicao} token={token} aoFechar={() => setForm(null)} aoSalvar={concluir} />}
    {detalhe && !form && <DetalheCampanhaJanela campanhaId={detalhe} resumo={campanhas.find((c) => c.id === detalhe) ?? null} hoje={hoje} token={token}
      aoFechar={() => setDetalhe(null)} aoEditar={() => { const c = campanhas.find((x) => x.id === detalhe) ?? null; setDetalhe(null); if (c) setForm({ campanha: c }); }} />}
    {historico && <HistoricoAlteracoes tabela="cap_campanhas" registroId={historico.id} titulo={`Histórico · ${historico.nome}`} token={token}
      aoFechar={() => setHistorico(null)} rotulos={ROTULOS_CAMPANHA} valores={valoresHistorico} />}
  </div></div>;
}
