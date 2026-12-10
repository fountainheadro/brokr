import { AgencyInvoiceRecord } from "./typ_invoice";
import { loadPdfLib } from "../../../server/utils/utl_lazy-native";

/**
 * Normalizes Romanian diacritics to clean WinAnsi-safe ASCII for built-in PDF Helvetica fonts,
 * guaranteeing zero encoding errors on any server environment without bundling multi-MB TTF files.
 */
function toPdfSafeText(input: unknown): string {
  return String(input ?? "")
    .replace(/[ăâ]/g, "a")
    .replace(/[ĂÂ]/g, "A")
    .replace(/î/g, "i")
    .replace(/Î/g, "I")
    .replace(/[șş]/g, "s")
    .replace(/[ȘŞ]/g, "S")
    .replace(/[țţ]/g, "t")
    .replace(/[ȚŢ]/g, "T")
    .replace(/€/g, "EUR")
    .replace(/[„”«»]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatDateRo(iso?: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

function formatMoney(val: number, currency: string): string {
  return `${Number(val || 0).toFixed(2)} ${currency}`;
}

function statusLabelRo(status: AgencyInvoiceRecord["status"]): string {
  switch (status) {
    case "paid":
      return "PLATITA";
    case "issued":
      return "EMISA (NEACHITATA)";
    case "overdue":
      return "RESTANTA";
    case "void":
      return "ANULATA";
    default:
      return "CIORNA";
  }
}

/**
 * Generates an A4 Romanian fiscal invoice / proforma PDF buffer using lazily loaded pdf-lib.
 */
export async function generateInvoicePdfBuffer(invoice: AgencyInvoiceRecord): Promise<Buffer> {
  const { pdfLib } = await loadPdfLib();
  const { PDFDocument, StandardFonts, rgb } = pdfLib;

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Factura ${invoice.invoiceNumber}`);
  pdfDoc.setAuthor(toPdfSafeText(invoice.issuer.companyName));
  pdfDoc.setSubject(`Abonament ${toPdfSafeText(invoice.agencyName)}`);

  const page = pdfDoc.addPage([595.28, 841.89]); // A4 portrait
  const { width, height } = page.getSize();
  const margin = 42;

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navy = rgb(5 / 255, 29 / 255, 53 / 255); // #051D35
  const gold = rgb(190 / 255, 150 / 255, 98 / 255); // #BE9662
  const slate = rgb(71 / 255, 85 / 255, 105 / 255);
  const darkText = rgb(15 / 255, 23 / 255, 42 / 255);
  const lightBg = rgb(248 / 255, 250 / 255, 252 / 255);
  const borderGray = rgb(226 / 255, 232 / 255, 240 / 255);
  const white = rgb(1, 1, 1);

  // Header Banner
  const headerHeight = 76;
  page.drawRectangle({
    x: 0,
    y: height - headerHeight,
    width,
    height: headerHeight,
    color: navy,
  });

  page.drawText("brokr.", {
    x: margin,
    y: height - 44,
    size: 24,
    font: fontBold,
    color: white,
  });
  page.drawText("PLATFORMA CRM IMOBILIAR", {
    x: margin,
    y: height - 60,
    size: 8,
    font: fontRegular,
    color: gold,
  });

  const docTitle = invoice.type === "proforma" ? "FACTURA PROFORMA" : "FACTURA FISCALA";
  const titleWidth = fontBold.widthOfTextAtSize(docTitle, 16);
  page.drawText(docTitle, {
    x: width - margin - titleWidth,
    y: height - 38,
    size: 16,
    font: fontBold,
    color: white,
  });

  const numberText = `Seria / Nr.: ${toPdfSafeText(invoice.invoiceNumber)}`;
  const numberWidth = fontRegular.widthOfTextAtSize(numberText, 10);
  page.drawText(numberText, {
    x: width - margin - numberWidth,
    y: height - 56,
    size: 10,
    font: fontRegular,
    color: gold,
  });

  // Meta strip
  let cursorY = height - headerHeight - 24;
  page.drawRectangle({
    x: margin,
    y: cursorY - 34,
    width: width - margin * 2,
    height: 40,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });

  const metaCols = [
    { label: "DATA EMITERII", value: formatDateRo(invoice.issuedAt) },
    { label: "DATA SCADENTEI", value: formatDateRo(invoice.dueAt) },
    { label: "PERIOADA FACTURATA", value: `${formatDateRo(invoice.periodStart)} - ${formatDateRo(invoice.periodEnd)}` },
    { label: "STATUS PLATA", value: statusLabelRo(invoice.status) },
  ];
  const colWidth = (width - margin * 2) / metaCols.length;
  metaCols.forEach((col, i) => {
    const x = margin + 10 + i * colWidth;
    page.drawText(col.label, { x, y: cursorY - 10, size: 7, font: fontBold, color: slate });
    page.drawText(toPdfSafeText(col.value), { x, y: cursorY - 24, size: 8.5, font: fontBold, color: darkText });
  });

  cursorY -= 58;

  // Issuer vs Customer 2-column cards
  const halfWidth = (width - margin * 2 - 16) / 2;
  const drawPartyBlock = (x: number, title: string, lines: string[]) => {
    page.drawText(title, { x, y: cursorY, size: 8.5, font: fontBold, color: gold });
    let y = cursorY - 16;
    lines.forEach((line, idx) => {
      if (!line) return;
      page.drawText(toPdfSafeText(line).slice(0, 56), {
        x,
        y,
        size: idx === 0 ? 10 : 8.5,
        font: idx === 0 ? fontBold : fontRegular,
        color: idx === 0 ? navy : darkText,
      });
      y -= 13;
    });
  };

  drawPartyBlock(margin, "FURNIZOR", [
    invoice.issuer.companyName,
    `CUI: ${invoice.issuer.cui}`,
    `Reg. Com.: ${invoice.issuer.regCom}`,
    `Sediu: ${invoice.issuer.address}`,
    `Banca: ${invoice.issuer.bankName}`,
    `IBAN: ${invoice.issuer.iban}`,
    `Email: ${invoice.issuer.email}`,
  ]);

  const customerLocation = [invoice.customer.address, invoice.customer.city, invoice.customer.county]
    .filter(Boolean)
    .join(", ");
  drawPartyBlock(margin + halfWidth + 16, "CLIENT (AGENTIE)", [
    invoice.customer.companyName || invoice.agencyName,
    invoice.customer.cui ? `CUI/CIF: ${invoice.customer.cui}` : "CUI/CIF: Necompletat",
    invoice.customer.regCom ? `Reg. Com.: ${invoice.customer.regCom}` : "",
    customerLocation ? `Adresa: ${customerLocation}` : "",
    invoice.customer.bankName ? `Banca: ${invoice.customer.bankName}` : "",
    invoice.customer.iban ? `IBAN: ${invoice.customer.iban}` : "",
    invoice.customer.billingEmail ? `Email: ${invoice.customer.billingEmail}` : "",
  ]);

  cursorY -= 126;

  // Line Items Table Header
  const tableWidth = width - margin * 2;
  page.drawRectangle({
    x: margin,
    y: cursorY - 22,
    width: tableWidth,
    height: 22,
    color: navy,
  });

  const colX = {
    nr: margin + 8,
    desc: margin + 32,
    qty: margin + 275,
    unitNet: margin + 322,
    vat: margin + 392,
    total: margin + 448,
  };

  page.drawText("#", { x: colX.nr, y: cursorY - 14, size: 8, font: fontBold, color: white });
  page.drawText("Denumire servicii", { x: colX.desc, y: cursorY - 14, size: 8, font: fontBold, color: white });
  page.drawText("Cant.", { x: colX.qty, y: cursorY - 14, size: 8, font: fontBold, color: white });
  page.drawText("Pret Net", { x: colX.unitNet, y: cursorY - 14, size: 8, font: fontBold, color: white });
  page.drawText("TVA", { x: colX.vat, y: cursorY - 14, size: 8, font: fontBold, color: white });
  page.drawText("Total", { x: colX.total, y: cursorY - 14, size: 8, font: fontBold, color: white });

  cursorY -= 22;

  invoice.lineItems.slice(0, 12).forEach((item, index) => {
    const rowHeight = 26;
    if (index % 2 === 1) {
      page.drawRectangle({
        x: margin,
        y: cursorY - rowHeight,
        width: tableWidth,
        height: rowHeight,
        color: lightBg,
      });
    }
    page.drawLine({
      start: { x: margin, y: cursorY - rowHeight },
      end: { x: margin + tableWidth, y: cursorY - rowHeight },
      thickness: 0.5,
      color: borderGray,
    });

    const textY = cursorY - 16;
    page.drawText(String(index + 1), { x: colX.nr, y: textY, size: 8.5, font: fontRegular, color: slate });
    page.drawText(toPdfSafeText(item.description).slice(0, 46), {
      x: colX.desc,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: darkText,
    });
    page.drawText(`${item.quantity} ${toPdfSafeText(item.unit || "buc")}`, {
      x: colX.qty,
      y: textY,
      size: 8,
      font: fontRegular,
      color: darkText,
    });
    page.drawText(formatMoney(item.unitPriceNet, invoice.currency), {
      x: colX.unitNet,
      y: textY,
      size: 8,
      font: fontRegular,
      color: darkText,
    });
    page.drawText(formatMoney(item.lineVat, invoice.currency), {
      x: colX.vat,
      y: textY,
      size: 8,
      font: fontRegular,
      color: slate,
    });
    page.drawText(formatMoney(item.lineGross, invoice.currency), {
      x: colX.total,
      y: textY,
      size: 8.5,
      font: fontBold,
      color: navy,
    });

    cursorY -= rowHeight;
  });

  // Totals Box
  cursorY -= 22;
  const totalsX = width - margin - 210;
  page.drawRectangle({
    x: totalsX,
    y: cursorY - 76,
    width: 210,
    height: 78,
    color: lightBg,
    borderColor: borderGray,
    borderWidth: 1,
  });

  const drawTotalRow = (label: string, value: string, y: number, bold = false) => {
    page.drawText(label, {
      x: totalsX + 12,
      y,
      size: bold ? 10 : 8.5,
      font: bold ? fontBold : fontRegular,
      color: bold ? navy : slate,
    });
    const valW = (bold ? fontBold : fontRegular).widthOfTextAtSize(value, bold ? 10 : 8.5);
    page.drawText(value, {
      x: totalsX + 198 - valW,
      y,
      size: bold ? 10 : 8.5,
      font: bold ? fontBold : fontRegular,
      color: bold ? navy : darkText,
    });
  };

  drawTotalRow("Subtotal net:", formatMoney(invoice.subtotalNet, invoice.currency), cursorY - 18);
  drawTotalRow(
    `TVA (${Math.round(invoice.vatRate * 100)}%):`,
    formatMoney(invoice.vatAmount, invoice.currency),
    cursorY - 36
  );
  page.drawLine({
    start: { x: totalsX + 12, y: cursorY - 46 },
    end: { x: totalsX + 198, y: cursorY - 46 },
    thickness: 1,
    color: gold,
  });
  drawTotalRow("TOTAL DE PLATA:", formatMoney(invoice.totalGross, invoice.currency), cursorY - 64, true);

  // Notes & Legal footer
  if (invoice.notes) {
    page.drawText("Observatii:", { x: margin, y: cursorY - 16, size: 8.5, font: fontBold, color: navy });
    page.drawText(toPdfSafeText(invoice.notes).slice(0, 95), {
      x: margin,
      y: cursorY - 30,
      size: 8,
      font: fontRegular,
      color: slate,
    });
  }

  page.drawLine({
    start: { x: margin, y: 58 },
    end: { x: width - margin, y: 58 },
    thickness: 0.75,
    color: borderGray,
  });
  page.drawText(
    "Factura circula fara semnatura si stampila conform art. 319 alin. (29) din Codul Fiscal (Legea nr. 227/2015).",
    {
      x: margin,
      y: 42,
      size: 7.5,
      font: fontRegular,
      color: slate,
    }
  );
  page.drawText(
    `Generat electronic de platforma brokr. | Furnizor facturare: ${toPdfSafeText(invoice.provider)} | ID: ${invoice.id}`,
    {
      x: margin,
      y: 28,
      size: 7,
      font: fontRegular,
      color: slate,
    }
  );

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
