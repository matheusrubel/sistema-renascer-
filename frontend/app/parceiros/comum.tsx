"use client";

import { ETAPAS_PROSPECCAO, type EtapaProspeccao } from "../../src/supabase";

/** Máscara visual de CPF (11 dígitos) ou CNPJ (14 dígitos); o banco recebe só os dígitos. */
export function mascararDocumento(valor: string | null | undefined): string {
  const d = (valor ?? "").replace(/\D/g, "").slice(0, 14);
  if (d.length <= 11) return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
  return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d{1,2})$/, "$1-$2");
}

const COR_ETAPA: Record<EtapaProspeccao, string> = {
  a_contatar: "bg-[#efedf3] text-[#5b5470]",
  em_contato: "bg-[#fbf4dc] text-[#6d5514]",
  proposta_enviada: "bg-[#f3eef9] text-[#4b3b73]",
  parceiro: "bg-[#e5f4e4] text-[#2b6038]",
  sem_interesse: "bg-[#fbebeb] text-[#9a2f2f]",
};

export function SeloEtapa({ etapa }: { etapa: EtapaProspeccao }) {
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${COR_ETAPA[etapa] ?? ""}`}>{ETAPAS_PROSPECCAO[etapa] ?? etapa}</span>;
}

export const mensagemDe = (e: unknown) => (e as Error)?.message || "Não foi possível concluir. Tente de novo.";
