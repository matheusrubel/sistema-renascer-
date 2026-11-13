import { DIAS_SEMANA } from "../../src/supabase";

export const hora = (valor?: string | null) => (valor ? valor.slice(0, 5) : "");
export const dataBR = (valor?: string | null) => (valor ? new Date(`${valor.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR") : "");
export const dataLonga = (valor: string) => new Date(`${valor.slice(0, 10)}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });

/** Data de hoje no fuso local (toISOString usaria UTC e pode adiantar o dia à noite). */
export const hojeISO = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export const diasTexto = (dias: number[]) => (dias.length ? [...dias].sort((a, b) => a - b).map((d) => DIAS_SEMANA[d]).join(", ") : "Sem dia fixo");
export const horarioTexto = (inicio?: string | null, fim?: string | null) => (inicio ? `${hora(inicio)}${fim ? ` às ${hora(fim)}` : ""}` : "");

export function idadeDe(nascimento?: string | null): number | null {
  if (!nascimento) return null;
  const nasc = new Date(`${nascimento.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(nasc.getTime())) return null;
  const agora = new Date();
  let anos = agora.getFullYear() - nasc.getFullYear();
  if (agora.getMonth() < nasc.getMonth() || (agora.getMonth() === nasc.getMonth() && agora.getDate() < nasc.getDate())) anos--;
  return anos >= 0 ? anos : null;
}

export const escapar = (valor: unknown) =>
  String(valor ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c] as string));
