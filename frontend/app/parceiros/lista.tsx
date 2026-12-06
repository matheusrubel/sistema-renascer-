"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Eye, FileSpreadsheet, Pencil, PhoneCall, Plus, Power, PowerOff, Printer } from "lucide-react";
import { BotaoIcone } from "../botao-icone";
import { useDialogos } from "@/components/dialogos";
import { HistoricoAlteracoes } from "../historico-alteracoes";
import { dataBR, escapar } from "../atividades/util";
import {
  ETAPAS_PROSPECCAO, TIPOS_DOACAO, TIPOS_PARCEIRO, listarParceiros, obterParceiro, salvarParceiro,
  type Epoca, type EtapaProspeccao, type FiltrosParceiros, type ParceiroLista, type TipoDoacao, type TipoParceiro,
} from "../../src/supabase";
import { abrirImpressao, baixarXlsx } from "../../src/exportacao";
import { moeda } from "../estoque/comum";
import { RegistrarContato } from "./interacao";
import { SeloEtapa, mensagemDe } from "./comum";

const ROTULOS_HISTORICO: Record<string, string> = {
  tipo: "Tipo", nome: "Nome", documento: "CPF/CNPJ", endereco: "Endereço", cidade: "Cidade", tipos_doacao: "Tipos de doação",
  observacoes: "Observações", ativo: "Situação", etapa: "Etapa", proximo_contato: "Próximo contato", responsavel_id: "Responsável",
};

/** Aba "Parceiros": filtros, tabela, exportação e ações de linha. */
export function ListaParceiros({ epocas, gestao, token, aoNovo, aoEditar, aoVer }: {
  epocas: Epoca[]; gestao: boolean; token: string; aoNovo: () => void; aoEditar: (id: string) => void; aoVer: (id: string) => void;
}) {
  const { confirmar } = useDialogos();
  const [busca, setBusca] = useState("");
  const [buscaAplicada, setBuscaAplicada] = useState("");
  const [tipo, setTipo] = useState("");
  const [tipoDoacao, setTipoDoacao] = useState("");
  const [epocaId, setEpocaId] = useState("");
  const [etapa, setEtapa] = useState("");
  const [ativo, setAtivo] = useState<NonNullable<FiltrosParceiros["ativo"]>>("ativos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [linhas, setLinhas] = useState<ParceiroLista[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [contato, setContato] = useState<ParceiroLista | null>(null);
  const [historico, setHistorico] = useState<ParceiroLista | null>(null);

  useEffect(() => { const espera = setTimeout(() => setBuscaAplicada(busca), 350); return () => clearTimeout(espera); }, [busca]);

  // Só a resposta da última requisição é aplicada (uma resposta antiga não sobrescreve os filtros novos).
  const requisicao = useRef(0);
  const carregar = useCallback(async () => {
    const n = ++requisicao.current;
    setCarregando(true); setErro("");
    try { const r = await listarParceiros({ busca: buscaAplicada, tipo, tipoDoacao, epocaId, etapa, ativo, de, ate }, token); if (n === requisicao.current) setLinhas(r ?? []); }
    catch (e) { if (n === requisicao.current) setErro(mensagemDe(e)); }
    finally { if (n === requisicao.current) setCarregando(false); }
  }, [buscaAplicada, tipo, tipoDoacao, epocaId, etapa, ativo, de, ate, token]);
  useEffect(() => { void carregar(); }, [carregar]);

  async function alternarAtivo(p: ParceiroLista) {
    setAviso(""); setErro("");
    const ok = await confirmar(p.ativo
      ? { titulo: "Desativar parceiro", mensagem: `“${p.nome}” deixa de aparecer nas buscas de entrada de estoque e de receita. O histórico é mantido.`, confirmar: "Desativar", perigo: true }
      : { titulo: "Reativar parceiro", mensagem: `“${p.nome}” volta a aparecer nas buscas de entrada de estoque e de receita.`, confirmar: "Reativar" });
    if (!ok) return;
    try {
      // Reenvia o cadastro completo com a situação trocada (contatos e épocas ficam como estão).
      const d = await obterParceiro(p.id, token);
      const x = d.parceiro;
      await salvarParceiro({ id: x.id, tipo: x.tipo, nome: x.nome, documento: x.documento ?? "", endereco: x.endereco ?? "", cidade: x.cidade ?? "", tiposDoacao: x.tipos_doacao,
        observacoes: x.observacoes ?? "", etapa: x.etapa, proximoContato: x.proximo_contato, ativo: !x.ativo }, d.contatos, d.epocas.map((e) => e.id), token);
      setAviso(p.ativo ? `Parceiro “${p.nome}” desativado.` : `Parceiro “${p.nome}” reativado.`);
      await carregar();
    } catch (e) { setErro(mensagemDe(e)); }
  }

  const filtrosTexto = () => [
    buscaAplicada.trim() && `Busca: ${buscaAplicada.trim()}`,
    tipo && `Tipo: ${TIPOS_PARCEIRO[tipo as TipoParceiro]}`,
    tipoDoacao && `Tipo de doação: ${TIPOS_DOACAO[tipoDoacao as TipoDoacao]}`,
    epocaId && `Época: ${epocas.find((e) => e.id === epocaId)?.nome ?? ""}`,
    etapa && `Etapa: ${ETAPAS_PROSPECCAO[etapa as EtapaProspeccao]}`,
    `Situação: ${ativo === "ativos" ? "ativos" : ativo === "inativos" ? "desativados" : "todos"}`,
    (de || ate) && `Doações de ${de ? dataBR(de) : "início"} a ${ate ? dataBR(ate) : "hoje"}`,
  ].filter(Boolean) as string[];

  const comValores = linhas.some((l) => l.total_receitas !== null);

  async function exportar() {
    setErro("");
    try {
      await baixarXlsx(`parceiros-${new Date().toISOString().slice(0, 10)}`, [{
        nome: "Parceiros",
        colunas: [
          { titulo: "Nome", chave: "nome", largura: 36 }, { titulo: "Tipo", chave: "tipo" }, { titulo: "Cidade", chave: "cidade" },
          { titulo: "Tipos de doação", chave: "tipos", largura: 30 }, { titulo: "Épocas", chave: "epocas_texto", largura: 30 },
          { titulo: "Etapa", chave: "etapa" }, { titulo: "Próximo contato", chave: "proximo_contato", tipo: "data", largura: 14 },
          { titulo: "Contato principal", chave: "contato" }, { titulo: "Telefone", chave: "telefone" }, { titulo: "E-mail", chave: "email", largura: 28 },
          { titulo: "Última doação", chave: "ultima_doacao", tipo: "data", largura: 14 }, { titulo: "Entradas no estoque", chave: "qtd_entradas", tipo: "numero" },
          ...(comValores ? [{ titulo: "Total de receitas", chave: "total_receitas", tipo: "moeda" as const, largura: 16 }] : []),
          { titulo: "Situação", chave: "situacao" },
        ],
        linhas: linhas.map((l) => ({
          ...l, tipo: TIPOS_PARCEIRO[l.tipo], tipos: l.tipos_doacao.map((t) => TIPOS_DOACAO[t]).join(", "), epocas_texto: l.epocas.join(", "),
          etapa: ETAPAS_PROSPECCAO[l.etapa], contato: l.contato_principal?.nome ?? "", telefone: l.contato_principal?.telefone ?? "", email: l.contato_principal?.email ?? "",
          situacao: l.ativo ? "Ativo" : "Desativado",
        })),
      }], { titulo: "Instituto de Ação Social Renascer · Parceiros e doadores", filtros: filtrosTexto(), aviso: "Contém dados de contato — uso restrito (LGPD)" });
    } catch (e) { setErro(mensagemDe(e) || "Não foi possível gerar a planilha."); }
  }

  function imprimir() {
    const corpo = linhas.map((l) => `<tr><td>${escapar(l.nome)}<br><small>${escapar(TIPOS_PARCEIRO[l.tipo])}</small></td><td>${escapar(l.cidade ?? "")}</td>
<td>${escapar(l.tipos_doacao.map((t) => TIPOS_DOACAO[t]).join(", "))}</td><td>${escapar(l.epocas.join(", "))}</td>
<td>${escapar(l.contato_principal ? [l.contato_principal.nome, l.contato_principal.telefone].filter(Boolean).join(" · ") : "")}</td>
<td>${escapar(dataBR(l.ultima_doacao))}</td><td>${escapar(ETAPAS_PROSPECCAO[l.etapa])}</td>${comValores ? `<td class="num">${escapar(moeda(l.total_receitas ?? 0))}</td>` : ""}</tr>`).join("");
    const ok = abrirImpressao("Parceiros e doadores", `<h1>Instituto de Ação Social Renascer · Parceiros e doadores</h1>
<p class="meta">${filtrosTexto().map(escapar).join(" · ")} · ${linhas.length} parceiro(s)</p>
<table><thead><tr><th>Nome</th><th>Cidade</th><th>Tipos de doação</th><th>Épocas</th><th>Contato principal</th><th>Última doação</th><th>Etapa</th>${comValores ? '<th class="num">Receitas</th>' : ""}</tr></thead><tbody>${corpo}</tbody></table>`);
    if (!ok) setErro("Permita pop-ups neste site para imprimir.");
  }

  return <section>
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[#eee9e2] bg-white p-4">
      <label className="min-w-56 flex-1 text-sm">Buscar<input value={busca} placeholder="Nome, CPF/CNPJ ou nome de contato" onChange={(e) => setBusca(e.target.value)} /></label>
      <label className="w-40 text-sm">Tipo<select value={tipo} onChange={(e) => setTipo(e.target.value)}><option value="">Todos</option>{Object.entries(TIPOS_PARCEIRO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <label className="w-40 text-sm">Tipo de doação<select value={tipoDoacao} onChange={(e) => setTipoDoacao(e.target.value)}><option value="">Todos</option>{Object.entries(TIPOS_DOACAO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <label className="w-44 text-sm">Época<select value={epocaId} onChange={(e) => setEpocaId(e.target.value)}><option value="">Todas</option>{epocas.map((e) => <option key={e.id} value={e.id}>{e.nome}{e.ativo ? "" : " (desativada)"}</option>)}</select></label>
      <label className="w-44 text-sm">Etapa<select value={etapa} onChange={(e) => setEtapa(e.target.value)}><option value="">Todas</option>{Object.entries(ETAPAS_PROSPECCAO).map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select></label>
      <label className="w-36 text-sm">Situação<select value={ativo} onChange={(e) => setAtivo(e.target.value as typeof ativo)}><option value="ativos">Ativos</option><option value="inativos">Desativados</option><option value="todos">Todos</option></select></label>
      <label className="w-40 text-sm">Doações de<input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
      <label className="w-40 text-sm">até<input type="date" value={ate} min={de || undefined} onChange={(e) => setAte(e.target.value)} /></label>
    </div>

    <div className="mt-4 flex flex-wrap items-center gap-2">
      {gestao && <button className="btn btn-primario" onClick={aoNovo}><Plus size={16} />Novo parceiro</button>}
      <div className="ml-auto flex gap-2">
        <button className="btn btn-secundario" disabled={!linhas.length} onClick={() => void exportar()}><FileSpreadsheet size={15} />Exportar Excel</button>
        <button className="btn btn-secundario" disabled={!linhas.length} onClick={imprimir}><Printer size={15} />Imprimir</button>
      </div>
    </div>

    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {aviso && <p role="status" className="mt-4 rounded-xl bg-[#e5f4e4] p-3 text-sm text-[#2b6038]">{aviso}</p>}

    <div className="mt-4 overflow-x-auto rounded-2xl border border-[#eee9e2] bg-white">
      <table className="w-full min-w-[1040px] text-left text-sm">
        <thead className="bg-[#faf9f7] text-xs text-gray-500"><tr><th className="p-4">Parceiro</th><th className="p-4">Cidade</th><th className="p-4">Tipos de doação</th><th className="p-4">Épocas</th><th className="p-4">Contato principal</th><th className="p-4">Última doação</th><th className="p-4">Etapa</th><th className="p-4">Ações</th></tr></thead>
        <tbody>
          {linhas.map((l) => <tr key={l.id} className="border-t border-[#f0ede8]">
            <td className="p-4"><span className={`font-medium ${l.ativo ? "" : "text-gray-400"}`}>{l.nome}</span>{!l.ativo && <span className="ml-2 text-xs text-gray-400">desativado</span>}
              <span className="block text-xs text-gray-500">{TIPOS_PARCEIRO[l.tipo]}</span></td>
            <td className="p-4">{l.cidade || "—"}</td>
            <td className="p-4"><div className="flex flex-wrap gap-1">{l.tipos_doacao.length ? l.tipos_doacao.map((t) => <span key={t} className="rounded-full bg-[#f3eef9] px-2 py-0.5 text-xs text-[#4b3b73]">{TIPOS_DOACAO[t]}</span>) : <span className="text-gray-400">—</span>}</div></td>
            <td className="p-4 text-xs text-gray-600">{l.epocas.join(", ") || "—"}</td>
            <td className="p-4">{l.contato_principal ? <>{l.contato_principal.nome}<span className="block text-xs text-gray-500">{l.contato_principal.telefone || l.contato_principal.email || ""}</span></> : <span className="text-gray-400">—</span>}</td>
            <td className="p-4">{l.ultima_doacao ? dataBR(l.ultima_doacao) : <span className="text-gray-400">—</span>}
              {(l.qtd_entradas > 0 || l.total_receitas) ? <span className="block text-xs text-gray-500">{[l.qtd_entradas ? `${l.qtd_entradas} entrada(s)` : "", l.total_receitas ? moeda(l.total_receitas) : ""].filter(Boolean).join(" · ")}</span> : null}</td>
            <td className="p-4"><SeloEtapa etapa={l.etapa} />{l.proximo_contato && <span className="mt-1 block text-xs text-gray-500">próximo: {dataBR(l.proximo_contato)}</span>}</td>
            <td className="p-3"><div className="flex items-center gap-0.5">
              <BotaoIcone rotulo="Ver histórico" icone={<Eye size={16} />} aoClicar={() => aoVer(l.id)} />
              {gestao && <>
                <BotaoIcone rotulo="Editar" icone={<Pencil size={16} />} aoClicar={() => aoEditar(l.id)} />
                {l.ativo && <BotaoIcone rotulo="Registrar contato" icone={<PhoneCall size={16} />} aoClicar={() => { setAviso(""); setContato(l); }} />}
                <BotaoIcone rotulo={l.ativo ? "Desativar" : "Ativar"} icone={l.ativo ? <PowerOff size={16} /> : <Power size={16} />} tom={l.ativo ? "perigo" : "sucesso"} aoClicar={() => void alternarAtivo(l)} />
                <BotaoIcone rotulo="Histórico de alterações" icone={<Clock size={16} />} aoClicar={() => setHistorico(l)} />
              </>}
            </div></td>
          </tr>)}
          {carregando && !linhas.length && <tr><td colSpan={8} className="p-8 text-center text-gray-500">Carregando…</td></tr>}
          {!carregando && !linhas.length && <tr><td colSpan={8} className="p-8 text-center text-gray-500">{(buscaAplicada || tipo || tipoDoacao || epocaId || etapa || de || ate || ativo !== "ativos")
            ? "Nenhum parceiro neste filtro." : gestao ? "Nenhum parceiro cadastrado." : "Nenhum parceiro cadastrado. Peça à coordenação para cadastrar."}</td></tr>}
        </tbody>
      </table>
    </div>

    {contato && <RegistrarContato parceiro={contato} token={token} aoFechar={() => setContato(null)}
      aoSalvar={async (m) => { setContato(null); setAviso(m); await carregar(); }} />}
    {historico && <HistoricoAlteracoes tabela="parceiros" registroId={historico.id} titulo={`Histórico de alterações · ${historico.nome}`} token={token}
      aoFechar={() => setHistorico(null)} rotulos={ROTULOS_HISTORICO}
      valores={(campo, valor) => campo === "etapa" ? ETAPAS_PROSPECCAO[valor as EtapaProspeccao] ?? null
        : campo === "tipo" ? TIPOS_PARCEIRO[valor as TipoParceiro] ?? null
        : campo === "tipos_doacao" && Array.isArray(valor) ? (valor.map((t) => TIPOS_DOACAO[t as TipoDoacao] ?? t).join(", ") || "—") : null} />}
  </section>;
}
