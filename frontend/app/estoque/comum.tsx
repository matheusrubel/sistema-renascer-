"use client";

import type { ReactNode } from "react";

export const qtd = (valor: number | null | undefined) =>
  valor === null || valor === undefined ? "—" : Number(valor).toLocaleString("pt-BR", { maximumFractionDigits: 3 });
export const moeda = (valor: number | null | undefined) =>
  valor === null || valor === undefined ? "" : Number(valor).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const diasAte = (data: string, hoje: string) =>
  Math.round((new Date(`${data}T12:00:00`).getTime() - new Date(`${hoje}T12:00:00`).getTime()) / 86400000);

/** Janela sobreposta simples (Esc ou clique fora fecha). */
export function Janela({ titulo, aoFechar, children, larga = false }: { titulo: string; aoFechar: () => void; children: ReactNode; larga?: boolean }) {
  return <div role="dialog" aria-modal="true" aria-label={titulo} className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
    onClick={aoFechar} onKeyDown={(e) => { if (e.key === "Escape") aoFechar(); }}>
    <article className={`max-h-[92vh] w-full ${larga ? "max-w-3xl" : "max-w-xl"} overflow-y-auto rounded-2xl bg-white p-6`} onClick={(e) => e.stopPropagation()}>
      <h2 className="text-xl font-semibold">{titulo}</h2>
      {children}
    </article>
  </div>;
}
