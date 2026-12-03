import {
  resolveStampUrl,
  selectStampVariant,
  type StampMode,
} from "@/lib/prolx-os/letter-stamps";
import {
  calculateServiceDuration,
  getLayoutVariant,
  getTemplateByKey,
  sanitizePdfFilename,
  type DocumentLayoutVariant,
} from "@/lib/prolx-os/letter-templates";

export interface BrandingConfig {
  registered_legal_name: string;
  public_brand_name: string;
  logo_url: string;
  registered_address?: string | null;
  registration_number?: string | null;
  official_email: string;
  official_phone?: string | null;
  website: string;
  verification_base_url?: string | null;
  letterhead_accent_color?: string | null;
  stamp_red_url?: string | null;
  stamp_teal_url?: string | null;
  stamp_seal_url?: string | null;
  stamp_mode?: StampMode | null;
  default_footer_text: string;
}

export interface LetterExportInput {
  letterId: string;
  letterType: string;
  category?: string;
  recipientName: string;
  recipientEmail?: string | null;
  subject: string;
  content: Record<string, string>;
  date: string;
  approvalStatus: string;
  verificationToken?: string | null;
  signatoryName?: string | null;
  signatoryDesignation?: string | null;
  branding: BrandingConfig;
}

interface ProcessedImage {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Formats ISO dates (YYYY-MM-DD or ISO timestamp) as "03 December 2026".
 */
export function formatCorporateDate(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const d = new Date(`${trimmed.slice(0, 10)}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) {
      return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(d);
    }
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(parsed);
  }
  return trimmed;
}

/**
 * Fits an image proportionally inside (maxW, maxH) using contain-style scaling.
 */
export function fitImageContain(
  naturalW: number,
  naturalH: number,
  maxW: number,
  maxH: number
): { w: number; h: number } {
  if (!naturalW || !naturalH) return { w: maxW, h: maxH };
  const scale = Math.min(maxW / naturalW, maxH / naturalH);
  return {
    w: Math.round(naturalW * scale * 100) / 100,
    h: Math.round(naturalH * scale * 100) / 100,
  };
}

/**
 * Loads an image in browser or Node.
 * In the browser, trims transparent margins, downscales to print-optimal resolution
 * (to keep PDFs well under 500 KB), and optionally applies subtle stamp rotation.
 */
async function loadOptimizedImage(
  url: string,
  opts: { maxPx: number; trimTransparent?: boolean; rotateDeg?: number }
): Promise<ProcessedImage | null> {
  if (!url || typeof window === "undefined" || typeof document === "undefined") return null;
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => resolve(null);
      el.src = encodeURI(url);
    });
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;

    // Step 1: Draw to temp canvas to optionally trim transparent margins
    const srcCanvas = document.createElement("canvas");
    srcCanvas.width = img.naturalWidth;
    srcCanvas.height = img.naturalHeight;
    const sCtx = srcCanvas.getContext("2d");
    if (!sCtx) return null;
    sCtx.drawImage(img, 0, 0);

    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;

    if (opts.trimTransparent) {
      const pixels = sCtx.getImageData(0, 0, sw, sh).data;
      let minX = sw;
      let minY = sh;
      let maxX = 0;
      let maxY = 0;
      for (let y = 0; y < sh; y += 2) {
        for (let x = 0; x < sw; x += 2) {
          const alpha = pixels[(y * sw + x) * 4 + 3];
          if (alpha > 12) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (maxX > minX && maxY > minY) {
        const pad = 6;
        sx = Math.max(0, minX - pad);
        sy = Math.max(0, minY - pad);
        sw = Math.min(img.naturalWidth - sx, maxX - minX + pad * 2);
        sh = Math.min(img.naturalHeight - sy, maxY - minY + pad * 2);
      }
    }

    // Step 2: Downscale to print-optimal maxPx & optionally apply subtle rotation
    const scale = Math.min(1, opts.maxPx / Math.max(sw, sh));
    const dw = Math.max(1, Math.round(sw * scale));
    const dh = Math.max(1, Math.round(sh * scale));

    const outCanvas = document.createElement("canvas");
    const rad = ((opts.rotateDeg || 0) * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    outCanvas.width = Math.ceil(dw * cos + dh * sin);
    outCanvas.height = Math.ceil(dw * sin + dh * cos);

    const oCtx = outCanvas.getContext("2d");
    if (!oCtx) return null;
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = "high";
    oCtx.translate(outCanvas.width / 2, outCanvas.height / 2);
    if (rad) oCtx.rotate(rad);
    oCtx.drawImage(srcCanvas, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);

    return {
      dataUrl: outCanvas.toDataURL("image/png"),
      width: outCanvas.width,
      height: outCanvas.height,
    };
  } catch {
    return null;
  }
}

async function loadImageBytes(url: string): Promise<Uint8Array | null> {
  if (!url || typeof window === "undefined") return null;
  try {
    const res = await fetch(encodeURI(url));
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

export function resolveLetterParagraphs(input: LetterExportInput): string[] {
  // Format date fields cleanly for display
  const formattedContent: Record<string, string> = { ...input.content };
  for (const k of [
    "date",
    "start_date",
    "end_date",
    "joining_date",
    "leaving_date",
    "effective_date",
    "termination_date",
    "last_working_date",
    "resignation_date",
    "acceptance_deadline",
    "payment_deadline",
    "extended_until",
    "valid_until",
    "response_deadline",
  ]) {
    if (formattedContent[k]) {
      formattedContent[k] = formatCorporateDate(formattedContent[k]);
    }
  }

  const tpl = getTemplateByKey(input.letterType);
  if (tpl) {
    return tpl
      .renderBody(formattedContent, input.recipientName, input.branding.registered_legal_name)
      .filter((p) => Boolean(p && p.trim()));
  }
  const entries = Object.entries(formattedContent)
    .filter(([k, v]) => k !== "date" && Boolean(v && String(v).trim()))
    .map(([k, v]) => `${k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}: ${v}`);
  return [`Dear ${input.recipientName},`, ...entries];
}

export function getStructuredSummaryRows(input: LetterExportInput, layout: DocumentLayoutVariant): [string, string][] {
  const c = input.content || {};
  const rows: [string, string][] = [];

  if (layout === "experience") {
    if (c.position) rows.push(["Verified Role", c.position]);
    if (c.department) rows.push(["Department", c.department]);
    if (c.joining_date) rows.push(["Start Date", formatCorporateDate(c.joining_date)]);
    if (c.leaving_date) rows.push(["End Date", formatCorporateDate(c.leaving_date)]);
    const dur = calculateServiceDuration(c.joining_date || c.start_date, c.leaving_date || c.end_date);
    if (dur) rows.push(["Verified Duration", dur]);
  } else if (layout === "recruitment") {
    if (c.position) rows.push(["Position", c.position]);
    if (c.department) rows.push(["Department", c.department]);
    if (c.start_date) rows.push(["Proposed Start", formatCorporateDate(c.start_date)]);
    if (c.salary) rows.push(["Compensation", `PKR ${c.salary}`]);
    if (c.office_location) rows.push(["Work Location", c.office_location]);
  } else if (layout === "financial") {
    if (c.position) rows.push(["Designation", c.position]);
    if (c.department) rows.push(["Department", c.department]);
    if (c.salary) rows.push(["Monthly Gross Salary", `PKR ${c.salary}`]);
    if (c.month_year) rows.push(["Certification Period", c.month_year]);
    if (c.bank_name) rows.push(["Disbursement Bank", c.bank_name]);
  } else if (layout === "hr_notice") {
    if (c.position) rows.push(["Role", c.position]);
    if (c.warning_type) rows.push(["Classification", c.warning_type]);
    const eff = c.effective_date || c.termination_date || c.last_working_date;
    if (eff) rows.push(["Effective Date", formatCorporateDate(eff)]);
  } else if (layout === "agreement") {
    rows.push(["Parties", `${input.branding.registered_legal_name} & ${input.recipientName}`]);
    rows.push(["Effective Date", formatCorporateDate(input.date)]);
  }

  return rows;
}

export async function generateCorporateLetterPDF(
  input: LetterExportInput
): Promise<{ blob: Blob; uint8: Uint8Array; sha256: string; filename: string }> {
  const { jsPDF } = await import("jspdf");
  const QRCode = await import("qrcode");

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const W = 210;
  const H = 297;
  const marginX = 20;
  const contentW = W - marginX * 2;

  // Deep Teal & Charcoal Brand Palette
  const teal: [number, number, number] = [0, 140, 131]; // #008C83
  const primaryText: [number, number, number] = [16, 24, 40]; // #101828
  const secondaryText: [number, number, number] = [71, 85, 105]; // #475569
  const borderCol: [number, number, number] = [228, 231, 236]; // #E4E7EC
  const infoBg: [number, number, number] = [240, 253, 250]; // #F0FDFA
  const verifyBg: [number, number, number] = [248, 250, 252]; // #F8FAFC

  const isIssued = input.approvalStatus === "issued";
  const layout = getLayoutVariant(input.letterType, input.category);
  const stampVariant = isIssued
    ? selectStampVariant(input.letterType, input.category, input.branding.stamp_mode || "auto")
    : null;
  const stampUrl = resolveStampUrl(stampVariant, input.branding);

  const [logoImg, stampImg] = await Promise.all([
    loadOptimizedImage(input.branding.logo_url || "/brand/prolx.png", { maxPx: 520, trimTransparent: true }),
    stampUrl
      ? loadOptimizedImage(stampUrl, { maxPx: 400, trimTransparent: true, rotateDeg: -6 })
      : Promise.resolve(null),
  ]);

  let qrDataUrl: string | null = null;
  if (isIssued && input.verificationToken) {
    const baseUrl = (input.branding.verification_base_url || input.branding.website || "https://prolx.cloud").replace(/\/$/, "");
    const verifyUrl = `${baseUrl}/verify/letter/${input.verificationToken}`;
    qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 200, margin: 1 });
  }

  const drawHeader = (pageNum: number) => {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, W, H, "F");

    // Top-left: Aspect-ratio preserved Prolx logo
    if (logoImg) {
      const fitted = fitImageContain(logoImg.width, logoImg.height, 46, 10.5);
      const logoY = 13 + (10.5 - fitted.h) / 2;
      try {
        doc.addImage(logoImg.dataUrl, "PNG", marginX, logoY, fitted.w, fitted.h, "prolx-logo", "FAST");
      } catch {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.setTextColor(...primaryText);
        doc.text(input.branding.public_brand_name || "Prolx Limited", marginX, 20);
      }
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.setTextColor(...primaryText);
      doc.text(input.branding.public_brand_name || "Prolx Limited", marginX, 20);
    }

    // Top-right: Company Identity & Reference
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...primaryText);
    doc.text(input.branding.registered_legal_name, W - marginX, 15, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...secondaryText);
    const contactLine = [input.branding.official_email, input.branding.website].filter(Boolean).join("  ·  ");
    doc.text(contactLine, W - marginX, 19.6, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...teal);
    doc.text(`Ref: ${input.letterId}${pageNum > 1 ? "  (Continued)" : ""}`, W - marginX, 24.2, { align: "right" });

    // Executive double-rule divider
    doc.setDrawColor(...teal);
    doc.setLineWidth(0.6);
    doc.line(marginX, 28, W - marginX, 28);
    doc.setDrawColor(...borderCol);
    doc.setLineWidth(0.2);
    doc.line(marginX, 29.2, W - marginX, 29.2);

    if (!isIssued) {
      doc.setTextColor(239, 68, 68);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(46);
      doc.text("DRAFT", W / 2, H / 2, { align: "center", angle: 35 });
    }
  };

  drawHeader(1);

  // Date & Status Row
  let y = 37;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...secondaryText);
  doc.text(`Date: ${formatCorporateDate(input.date)}`, marginX, y);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(isIssued ? 0 : 180, isIssued ? 140 : 83, isIssued ? 131 : 9);
  doc.text(
    isIssued ? "OFFICIAL ISSUED DOCUMENT" : `DRAFT · ${input.approvalStatus.toUpperCase()}`,
    W - marginX,
    y,
    { align: "right" }
  );

  // Recipient Block
  y += 9;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...secondaryText);
  doc.text("TO:", marginX, y);

  y += 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(...primaryText);
  const recNameLines = doc.splitTextToSize(input.recipientName, contentW);
  doc.text(recNameLines, marginX, y);
  y += recNameLines.length * 4.8;

  if (input.recipientEmail) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...secondaryText);
    doc.text(input.recipientEmail, marginX, y);
    y += 4.5;
  }

  // Subject
  y += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(...primaryText);
  const subjText = layout === "agreement" ? input.subject.toUpperCase() : `Subject: ${input.subject}`;
  const subjLines = doc.splitTextToSize(subjText, contentW);
  doc.text(subjLines, marginX, y);
  y += subjLines.length * 5.4 + 3;

  // Structured Summary Box
  const summaryRows = getStructuredSummaryRows(input, layout);
  if (summaryRows.length > 0) {
    const boxH = summaryRows.length * 6 + 6;
    doc.setFillColor(...infoBg);
    doc.setDrawColor(...borderCol);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentW, boxH, 1.5, 1.5, "FD");
    let ry = y + 5.5;
    for (const [k, v] of summaryRows) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.setTextColor(...teal);
      doc.text(k, marginX + 4, ry);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...primaryText);
      const valLine = doc.splitTextToSize(v, contentW - 54)[0] || v;
      doc.text(valLine, marginX + 48, ry);
      ry += 6;
    }
    y += boxH + 6;
  }

  // Body Paragraphs with clean pagination
  const paragraphs = resolveLetterParagraphs(input);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...primaryText);

  const pageBottomLimit = H - 28;
  let currentPage = 1;

  for (const para of paragraphs) {
    const wrapped = doc.splitTextToSize(para, contentW);
    for (let li = 0; li < wrapped.length; li++) {
      if (y > pageBottomLimit) {
        doc.addPage();
        currentPage++;
        drawHeader(currentPage);
        y = 37;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        doc.setTextColor(...primaryText);
      }
      doc.text(wrapped[li], marginX, y);
      y += 5.2;
    }
    y += 3.2;
  }

  // Authorization, Stamp & Verification Section (kept together)
  const authHeight = layout === "agreement" ? 68 : 44;
  if (y + authHeight > H - 22) {
    doc.addPage();
    currentPage++;
    drawHeader(currentPage);
    y = 38;
  } else {
    y += 6;
  }

  // Integrated Stamp immediately above signature line (ONLY on issued documents)
  if (isIssued && stampImg) {
    const fittedStamp = fitImageContain(stampImg.width, stampImg.height, 33, 33);
    try {
      doc.addImage(
        stampImg.dataUrl,
        "PNG",
        marginX + 26,
        y,
        fittedStamp.w,
        fittedStamp.h,
        "prolx-stamp",
        "FAST"
      );
    } catch {
      // Skip stamp if decode fails
    }
  }

  const sigLineY = y + 22;
  doc.setDrawColor(...borderCol);
  doc.setLineWidth(0.45);
  doc.line(marginX, sigLineY, marginX + 62, sigLineY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...primaryText);
  doc.text(input.signatoryName || "Authorized Signatory", marginX, sigLineY + 5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...secondaryText);
  doc.text(input.signatoryDesignation || input.branding.registered_legal_name, marginX, sigLineY + 9.5);

  // Compact Verification Block on Right (aligned horizontally with signatory section)
  if (isIssued && qrDataUrl) {
    const boxW = 66;
    const boxH = 26;
    const boxX = W - marginX - boxW;
    const boxY = y + 4;

    doc.setFillColor(...verifyBg);
    doc.setDrawColor(...borderCol);
    doc.setLineWidth(0.3);
    doc.roundedRect(boxX, boxY, boxW, boxH, 1.5, 1.5, "FD");

    doc.addImage(qrDataUrl, "PNG", boxX + 2.5, boxY + 2.5, 21, 21, "prolx-qr", "FAST");

    const textX = boxX + 26;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...teal);
    doc.text("SCAN TO VERIFY", textX, boxY + 7);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(...primaryText);
    doc.text(input.letterId, textX, boxY + 12.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(...secondaryText);
    doc.text("Official Verification", textX, boxY + 17.5);
    doc.text((input.branding.website || "prolx.cloud").replace(/^https?:\/\//, ""), textX, boxY + 21.5);
  }

  // Agreement Recipient Acceptance Row
  if (layout === "agreement") {
    const recY = sigLineY + 20;
    doc.setDrawColor(...borderCol);
    doc.setLineWidth(0.45);
    doc.line(marginX, recY, marginX + 62, recY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(...primaryText);
    doc.text(input.recipientName, marginX, recY + 5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...secondaryText);
    doc.text("Accepted & Signed (Recipient) · Date: ____________", marginX, recY + 9.5);
  }

  // Consistent Footer & Page Numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...borderCol);
    doc.setLineWidth(0.3);
    doc.line(marginX, H - 19, W - marginX, H - 19);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...secondaryText);
    doc.text(input.branding.default_footer_text, marginX, H - 13);
    doc.text(`Page ${p} of ${totalPages}`, W - marginX, H - 13, { align: "right" });
  }

  const arrayBuffer = doc.output("arraybuffer");
  const uint8 = new Uint8Array(arrayBuffer);
  const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
  const sha256 = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return {
    blob: new Blob([arrayBuffer], { type: "application/pdf" }),
    uint8,
    sha256,
    filename: sanitizePdfFilename(input.subject, input.letterId, "pdf"),
  };
}

export async function generateCorporateLetterDOCX(input: LetterExportInput): Promise<{ blob: Blob; filename: string }> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun } = await import("docx");
  const paragraphs = resolveLetterParagraphs(input);
  const isIssued = input.approvalStatus === "issued";
  const stampVariant = isIssued
    ? selectStampVariant(input.letterType, input.category, input.branding.stamp_mode || "auto")
    : null;
  const stampUrl = resolveStampUrl(stampVariant, input.branding);
  const [logoBytes, stampBytes] = await Promise.all([
    loadImageBytes(input.branding.logo_url || "/brand/prolx.png"),
    stampUrl ? loadImageBytes(stampUrl) : Promise.resolve(null),
  ]);

  const doc = new Document({
    sections: [
      {
        children: [
          ...(logoBytes
            ? [
                new Paragraph({
                  children: [
                    new ImageRun({
                      data: logoBytes,
                      transformation: { width: 150, height: 32 }, // ~4.7:1 ratio for prolx.png
                      type: "png",
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            children: [new TextRun({ text: input.branding.registered_legal_name, bold: true })],
          }),
          new Paragraph({
            children: [
              new TextRun({
                text: `Ref: ${input.letterId} | Date: ${formatCorporateDate(input.date)} | Editable Copy (Authoritative record is the issued PDF)`,
                size: 18,
                color: "475569",
              }),
            ],
          }),
          new Paragraph({ text: "" }),
          new Paragraph({ children: [new TextRun({ text: `To: ${input.recipientName}`, bold: true })] }),
          new Paragraph({ children: [new TextRun({ text: `Subject: ${input.subject}`, bold: true })] }),
          new Paragraph({ text: "" }),
          ...paragraphs.map(
            (p) =>
              new Paragraph({
                spacing: { after: 160 },
                children: [new TextRun({ text: p, size: 22 })],
              })
          ),
          new Paragraph({ text: "" }),
          ...(isIssued && stampBytes
            ? [
                new Paragraph({
                  children: [
                    new ImageRun({
                      data: stampBytes,
                      transformation: { width: 120, height: 80 }, // 3:2 ratio
                      type: "png",
                    }),
                  ],
                }),
              ]
            : []),
          new Paragraph({
            children: [new TextRun({ text: input.signatoryName || "Authorized Signatory", bold: true })],
          }),
          new Paragraph({
            children: [new TextRun({ text: input.signatoryDesignation || input.branding.registered_legal_name, size: 20 })],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  return { blob, filename: sanitizePdfFilename(input.subject, input.letterId, "docx") };
}
