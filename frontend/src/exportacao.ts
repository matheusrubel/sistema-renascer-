// Exportação compartilhada: planilha Excel (.xlsx real, com exceljs carregado só ao exportar),
// CSV (modelos de importação) e janela de impressão.

export type ColunaPlanilha = { titulo: string; chave: string; tipo?: "texto" | "numero" | "moeda" | "data" | "percentual"; largura?: number };
export type AbaPlanilha = { nome: string; colunas: ColunaPlanilha[]; linhas: Record<string, unknown>[] };

const FORMATOS: Partial<Record<NonNullable<ColunaPlanilha["tipo"]>, string>> = {
  data: "dd/mm/yyyy",
  moeda: '"R$" #,##0.00',
  percentual: '0.0"%"',
};

/** Nome de aba aceito pelo Excel: até 31 caracteres, sem []:*?/\ e sem repetir. */
function nomeDeAba(nome: string, usados: Set<string>): string {
  const base = (nome.replace(/[[\]:*?/\\]/g, " ").trim() || "Planilha").slice(0, 31);
  let final = base;
  for (let i = 2; usados.has(final.toLowerCase()); i++) final = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  usados.add(final.toLowerCase());
  return final;
}

function valorDaCelula(valor: unknown, tipo: ColunaPlanilha["tipo"]): unknown {
  if (valor === null || valor === undefined || valor === "") return null;
  if (tipo === "data") {
    const texto = String(valor).slice(0, 10);
    const [a, m, d] = texto.split("-").map(Number);
    return a && m && d ? new Date(Date.UTC(a, m - 1, d)) : texto;
  }
  if (tipo === "numero" || tipo === "moeda" || tipo === "percentual") {
    const numero = Number(valor);
    return Number.isFinite(numero) ? numero : String(valor);
  }
  // Texto sempre como texto: o exceljs só grava fórmula quando recebe { formula }, nunca a partir de uma string.
  return String(valor);
}

function baixarBlob(blob: Blob, nomeArquivo: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function baixarXlsx(nomeArquivo: string, abas: AbaPlanilha[], info?: { titulo: string; filtros?: string[]; aviso?: string }): Promise<void> {
  const modulo = await import("exceljs");
  const ExcelJS = (modulo as unknown as { default?: typeof modulo }).default ?? modulo;
  const livro = new ExcelJS.Workbook();
  livro.creator = "Sistema Renascer";
  livro.created = new Date();
  const usados = new Set<string>();

  if (info) {
    const folha = livro.addWorksheet(nomeDeAba("Informações", usados));
    folha.getColumn(1).width = 90;
    folha.addRow([info.titulo]).font = { bold: true, size: 14, color: { argb: "FF332652" } };
    folha.addRow([`Gerado em ${new Date().toLocaleString("pt-BR")}`]);
    if (info.filtros?.length) { folha.addRow([]); folha.addRow(["Filtros"]).font = { bold: true }; for (const f of info.filtros) folha.addRow([f]); }
    if (info.aviso) { folha.addRow([]); folha.addRow([info.aviso]).font = { bold: true, color: { argb: "FF9A2F2F" } }; }
  }

  for (const aba of abas) {
    const folha = livro.addWorksheet(nomeDeAba(aba.nome, usados), { views: [{ state: "frozen", ySplit: 1 }] });
    folha.columns = aba.colunas.map((c) => ({
      header: c.titulo, key: c.chave,
      width: c.largura ?? Math.min(60, Math.max(10, c.titulo.length + 2, ...aba.linhas.slice(0, 200).map((l) => String(l[c.chave] ?? "").length + 2))),
      style: FORMATOS[c.tipo ?? "texto"] ? { numFmt: FORMATOS[c.tipo ?? "texto"] } : {},
    }));
    const cabecalho = folha.getRow(1);
    cabecalho.font = { bold: true, color: { argb: "FF332652" } };
    cabecalho.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3EFF9" } };
    for (const linha of aba.linhas) {
      folha.addRow(Object.fromEntries(aba.colunas.map((c) => [c.chave, valorDaCelula(linha[c.chave], c.tipo)])));
    }
  }

  const conteudo = await livro.xlsx.writeBuffer();
  baixarBlob(new Blob([conteudo], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), nomeArquivo.endsWith(".xlsx") ? nomeArquivo : `${nomeArquivo}.xlsx`);
}

/** CSV com BOM e ";" (abre direto no Excel em português); protege contra fórmulas (=, +, -, @). */
export function baixarCsv(nome: string, colunas: ColunaPlanilha[], linhas: Record<string, unknown>[]): void {
  const celula = (valor: unknown) => {
    let texto = String(valor ?? "");
    if (/^[=+\-@]/.test(texto)) texto = `'${texto}`;
    return `"${texto.replace(/"/g, '""')}"`;
  };
  const csv = [colunas.map((c) => celula(c.titulo)).join(";"), ...linhas.map((l) => colunas.map((c) => celula(l[c.chave])).join(";"))].join("\r\n");
  baixarBlob(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }), nome.endsWith(".csv") ? nome : `${nome}.csv`);
}

const CSS_IMPRESSAO = `body{font:12px/1.45 Arial,sans-serif;color:#292535;margin:28px}h1{font-size:17px;color:#332652;margin:0}.meta{color:#67766b;font-size:11px}
table{width:100%;border-collapse:collapse;margin-top:12px}th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #dce4dc;vertical-align:top}
th{background:#f3eff9}td.num,th.num{text-align:right;white-space:nowrap}h2{font-size:13px;color:#332652;margin:16px 0 4px}p{margin:2px 0}`;

/** Abre a janela de impressão. O corpo já deve vir escapado. Devolve false se o navegador bloquear a janela. */
export function abrirImpressao(titulo: string, corpoHtml: string): boolean {
  const janela = window.open("", "_blank", "width=1000,height=900");
  if (!janela) return false;
  const tituloSeguro = titulo.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[c] as string));
  janela.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${tituloSeguro}</title><style>${CSS_IMPRESSAO}</style></head><body>
${corpoHtml}
<script>window.onload=()=>window.print()<\/script></body></html>`);
  janela.document.close();
  return true;
}

// --- "Menos de 3" (LGPD): grupos de 1 ou 2 pessoas não mostram a quantidade -------------------------------------
export const MENOS_DE_3 = "menos de 3";
export const NOTA_MENOS_DE_3 = "Para proteger a identidade das pessoas, grupos com 1 ou 2 pessoas aparecem como “menos de 3”.";
export const AVISO_LGPD = "Contém dados pessoais — uso restrito (LGPD). Não compartilhe fora da finalidade institucional.";

/** Devolve "menos de 3" quando 1 <= n <= 2; caso contrário, o próprio número. */
export function mascararContagem(n: number): string | number {
  return n >= 1 && n <= 2 ? MENOS_DE_3 : n;
}

/** Contagem que já veio mascarada do banco ({ quantidade: null, menos_de_3: true }). */
export function textoContagem(c: { quantidade: number | null; menos_de_3: boolean } | null | undefined): string | number {
  if (!c) return 0;
  return c.menos_de_3 ? MENOS_DE_3 : Number(c.quantidade ?? 0);
}
