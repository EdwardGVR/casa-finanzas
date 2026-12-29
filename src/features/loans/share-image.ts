import type { LoanShareCard } from "./share-card";

// Dibuja la tarjeta del préstamo en un canvas y la comparte como PNG.
//
// Mismo enfoque que la cuenta repartida (`src/features/splits/statement.ts`):
// se pinta a mano en vez de convertir el DOM a imagen. Así la imagen no
// depende del tema ni del ancho de la pantalla de quien la comparte, y no
// hace falta añadir una dependencia para rasterizar HTML.

const WIDTH = 1080;
const PAD = 48;
const INNER = WIDTH - PAD * 2;
const TEXT = INNER - 56;

const INK = "#232039";
const PURPLE = "#6542ac";
const MUTED = "#716d83";
const PAPER = "#f5f3fa";
const GREEN = "#12775c";

const font = (size: number, bold = false) =>
  `${bold ? "700 " : "400 "}${size}px Arial, Helvetica, sans-serif`;

function wrap(
  ctx: CanvasRenderingContext2D,
  value: string,
  max: number,
): string[] {
  const out: string[] = [];
  for (const paragraph of value.split("\n")) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export function drawLoanCard(card: LoanShareCard): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = 10;
  const ctx = canvas.getContext("2d")!;

  // Primero se mide, porque el alto depende de cuántas líneas ocupe el texto.
  const lines = (value: string, size: number, bold = false, max = TEXT) => {
    ctx.font = font(size, bold);
    return wrap(ctx, value, max);
  };
  const notes = card.notes ? lines(card.notes, 26) : [];
  const items = card.items.map((item) => ({
    ...item,
    nameLines: lines(item.name, 30, true),
    detailLines: lines(item.detail, 25),
    paymentLines: item.payments.flatMap((payment) => lines(payment, 23)),
  }));
  const itemHeight = (item: (typeof items)[number]) =>
    44 +
    item.nameLines.length * 38 +
    item.detailLines.length * 32 +
    item.paymentLines.length * 30;

  // 220 es lo que ocupan encabezado, monto, resumen y fechas con su margen;
  // lo demás solo aparece cuando hay contenido.
  const summary =
    220 +
    (card.alias ? 32 : 0) +
    (card.origin ? 34 : 0) +
    (notes.length ? 12 + notes.length * 34 : 0);
  const header = 212;
  const height =
    header +
    32 +
    summary +
    (items.length
      ? 62 + items.reduce((all, item) => all + itemHeight(item) + 12, 0)
      : 0) +
    78;

  canvas.height = height;

  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    r = 0,
  ) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    color = INK,
    bold = false,
    right = false,
    max?: number,
  ) => {
    ctx.font = font(size, bold);
    ctx.fillStyle = color;
    ctx.textAlign = right ? "right" : "left";
    ctx.fillText(value, x, y, max);
  };

  rect(0, 0, WIDTH, height, PAPER);
  rect(0, 0, WIDTH, header, INK);
  rect(0, 0, WIDTH, 10, "#e69565");
  text("QUIPU    /    PRÉSTAMO", PAD, 62, 24, "#f5b48d", true);
  text(
    card.status.toUpperCase(),
    WIDTH - PAD,
    62,
    24,
    card.paid ? "#7fd1b9" : card.alert ? "#f3a39c" : "#d8cee9",
    true,
    true,
  );

  ctx.fillStyle = card.color;
  ctx.beginPath();
  ctx.arc(PAD + 32, 142, 32, 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = "center";
  ctx.font = font(32);
  ctx.fillText(card.emoji, PAD + 32, 154);
  text(card.person, PAD + 84, 156, 44, "#ffffff", true, false, INNER - 120);

  let y = header + 32;
  rect(PAD, y, INNER, summary, "#ffffff", 20);
  let line = y + 52;
  text(card.heading, PAD + 28, line, 26, MUTED);
  line += 62;
  text(card.amount, PAD + 28, line, 58, card.paid ? GREEN : PURPLE, true);
  line += 44;
  text(card.caption, PAD + 28, line, 26, INK, false, false, TEXT);
  line += 36;
  text(card.dates, PAD + 28, line, 24, MUTED, false, false, TEXT);
  if (card.alias) {
    line += 32;
    text(
      `Nombre registrado: ${card.alias}`,
      PAD + 28,
      line,
      24,
      MUTED,
      false,
      false,
      TEXT,
    );
  }
  if (card.origin) {
    line += 34;
    text(card.origin, PAD + 28, line, 24, MUTED, false, false, TEXT);
  }
  if (notes.length) line += 12;
  for (const note of notes) {
    line += 34;
    text(note, PAD + 28, line, 26, INK);
  }
  y += summary;

  if (items.length) {
    y += 56;
    text("COMPRAS, ÍTEMS Y ABONOS", PAD + 4, y, 24, MUTED, true);
    y += 18;
    for (const item of items) {
      const h = itemHeight(item);
      rect(PAD, y, INNER, h, "#ffffff", 20);
      let row = y + 46;
      for (const value of item.nameLines) {
        text(value, PAD + 28, row, 30, INK, true);
        row += 38;
      }
      for (const value of item.detailLines) {
        text(value, PAD + 28, row, 25, MUTED);
        row += 32;
      }
      for (const value of item.paymentLines) {
        text(value, PAD + 28, row, 23, PURPLE);
        row += 30;
      }
      y += h + 12;
    }
  }

  ctx.font = font(22);
  ctx.fillStyle = MUTED;
  ctx.textAlign = "center";
  ctx.fillText("Generado con Quipu", WIDTH / 2, height - 34);
  return canvas;
}

export type ShareResult = "shared" | "saved" | "cancelled";

function toBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Sin imagen."))),
      "image/png",
    ),
  );
}

export async function shareLoanCard(card: LoanShareCard): Promise<ShareResult> {
  const blob = await toBlob(drawLoanCard(card));
  const file = new File([blob], card.filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: `Préstamo · ${card.person}`,
      });
      return "shared";
    } catch (error) {
      // Cancelar el diálogo del sistema no es un fallo que haya que avisar.
      if (error instanceof Error && error.name === "AbortError")
        return "cancelled";
    }
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = card.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  return "saved";
}
