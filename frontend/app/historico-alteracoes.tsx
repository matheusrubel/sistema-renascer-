"use client";

import { useEffect, useState, type ReactNode } from "react";
import { historicoAlteracoes, type Alteracao } from "../src/supabase";
import { Janela } from "./estoque/comum";

const dataHora = (valor: string) => new Date(valor).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

function valorTexto(valor: unknown, campo: string): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (typeof valor === "boolean") return campo === "ativo" ? (valor ? "Ativo" : "Desativado") : valor ? "Sim" : "Não";
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return new Date(`${valor}T12:00:00`).toLocaleDateString("pt-BR");
  return typeof valor === "object" ? JSON.stringify(valor) : String(valor);
}

/**
 * Histórico de alterações de um registro (trilha de auditoria do banco).
 * `rotulos` traduz o nome das colunas; `valores` traduz valores (ex.: ids de conta para o nome); `extra` mostra conteúdo adicional acima.
 */
export function HistoricoAlteracoes({ tabela, registroId, titulo, token, aoFechar, rotulos = {}, valores, extra }: {
  tabela: string; registroId: string; titulo: string; token: string; aoFechar: () => void;
  rotulos?: Record<string, string>; valores?: (campo: string, valor: unknown) => string | null; extra?: ReactNode;
}) {
  const [itens, setItens] = useState<Alteracao[] | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    historicoAlteracoes(tabela, registroId, token).then((r) => { if (ativo) setItens(r ?? []); }).catch((e) => { if (ativo) { setErro((e as Error).message); setItens([]); } });
    return () => { ativo = false; };
  }, [tabela, registroId, token]);

  const mostrar = (campo: string, valor: unknown) => valores?.(campo, valor) ?? valorTexto(valor, campo);

  return <Janela titulo={titulo} aoFechar={aoFechar}>
    {extra}
    {erro && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{erro}</p>}
    {itens === null && <p className="mt-4 text-sm text-gray-500">Carregando…</p>}
    {itens && !itens.length && !erro && <p className="mt-4 text-sm text-gray-500">Nenhuma alteração registrada.</p>}
    {itens && itens.length > 0 && <ol className="mt-4 space-y-3">{itens.map((a, i) => <li key={`${a.em}-${i}`} className="rounded-xl border border-[#eee9e2] p-3 text-sm">
      <p className="font-medium">{a.acao === "insert" ? "Cadastro" : "Alteração"} <span className="font-normal text-gray-500">· {dataHora(a.em)} · {a.usuario || "sistema"}</span></p>
      {a.campos_alterados.length > 0 && <ul className="mt-1.5 space-y-0.5 text-gray-700">{a.campos_alterados.map((c) => <li key={c.campo}>
        <span className="text-gray-500">{rotulos[c.campo] ?? c.campo}:</span>{" "}
        {a.acao === "update" && <><span className="line-through decoration-gray-400">{mostrar(c.campo, c.antes)}</span>{" → "}</>}
        <strong className="font-medium">{mostrar(c.campo, c.depois)}</strong>
      </li>)}</ul>}
    </li>)}</ol>}
    <div className="form-acoes"><button className="btn btn-secundario" onClick={aoFechar}>Fechar</button></div>
  </Janela>;
}
