import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { jsPDF } from "jspdf";
import QRCode from "qrcode";
import { Document, Packer, Paragraph, TextRun, ImageRun } from "docx";

const OUT_DIR = path.join(process.cwd(), "outputs", "test-pdfs");

const STAMPS = {
  red: "/ChatGPT Image Dec 3, 2026, 04_43_20 PM-3.png",
  teal: "/ChatGPT Image Dec 3, 2026, 04_43_19 PM-2.png",
  seal: "/ChatGPT Image Dec 3, 2026, 04_43_18 PM-1.png",
};

function selectStampForTest(letterType, category) {
  if (["warning_letter", "termination_letter", "show_cause_notice"].includes(letterType)) return "red";
  if (["partnership_agreement", "business_collaboration_mou", "company_experience_capability", "revenue_sharing_agreement"].includes(letterType) || category === "commercial") return "seal";
  return "teal";
}

async function renderStampedPdf({ id, letterType, category, subject, recipient, bodyLines, token, isIssued }) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const logoBuf = await fs.readFile(path.join(process.cwd(), "public", "brand", "prolx.png"));
  const logoW = logoBuf.readUInt32BE(16);
  const logoH = logoBuf.readUInt32BE(20);
  const logoScale = Math.min(46 / logoW, 10.5 / logoH);
  const fittedLogoW = Math.round(logoW * logoScale * 100) / 100;
  const fittedLogoH = Math.round(logoH * logoScale * 100) / 100;
  const logoData = `data:image/png;base64,${logoBuf.toString("base64")}`;

  const stampVariant = isIssued ? selectStampForTest(letterType, category) : null;
  let stampData = null;
  let fittedStampW = 33;
  let fittedStampH = 22;
  if (stampVariant) {
    const stampBuf = await fs.readFile(path.join(process.cwd(), "public", STAMPS[stampVariant].slice(1)));
    const sw = stampBuf.readUInt32BE(16);
    const sh = stampBuf.readUInt32BE(20);
    const sScale = Math.min(33 / sw, 33 / sh);
    fittedStampW = Math.round(sw * sScale * 100) / 100;
    fittedStampH = Math.round(sh * sScale * 100) / 100;
    stampData = `data:image/png;base64,${stampBuf.toString("base64")}`;
  }

  doc.addImage(logoData, "PNG", 20, 13, fittedLogoW, fittedLogoH, "prolx-logo", "FAST");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("PROLX (SMC-PRIVATE) LIMITED", 190, 15, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(`Ref: ${id}`, 190, 24, { align: "right" });
  doc.setDrawColor(0, 140, 131);
  doc.line(20, 28, 190, 28);

  if (!isIssued) {
    doc.setFontSize(42);
    doc.setTextColor(239, 68, 68);
    doc.text("DRAFT", 105, 148, { align: "center", angle: 35 });
    doc.setTextColor(16, 24, 40);
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(subject, 20, 44);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`Recipient: ${recipient}`, 20, 52);

  let y = 62;
  for (const line of bodyLines) {
    const wrapped = doc.splitTextToSize(line, 170);
    for (const w of wrapped) {
      if (y > 235) {
        doc.addPage();
        y = 30;
      }
      doc.text(w, 20, y);
      y += 5.5;
    }
    y += 3;
  }

  // Signature, Stamp (33x22mm = 3:2 aspect ratio) & QR on opposite side
  const sigY = Math.min(242, y + 10);
  doc.line(20, sigY + 14, 74, sigY + 14);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.text("Authorized Signatory", 20, sigY + 19);

  if (isIssued && stampData) {
    doc.addImage(stampData, "PNG", 46, sigY - 8, fittedStampW, fittedStampH, "prolx-stamp", "FAST");
  }

  if (isIssued && token) {
    const qr = await QRCode.toDataURL(`https://prolx.cloud/verify/letter/${token}`, { width: 220, margin: 2 });
    doc.addImage(qr, "PNG", 166, sigY - 1, 24, 24);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.text("Scan to verify", 178, sigY + 26, { align: "center" });
  }

  const arr = new Uint8Array(doc.output("arraybuffer"));
  const sha256 = crypto.createHash("sha256").update(arr).digest("hex");
  return { arr, sha256, pages: doc.getNumberOfPages(), stampVariant };
}

test("Generates valid A4 PDFs with Red, Teal, and Seal official stamps + QR codes (and NO stamp on Drafts)", async () => {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const cases = [
    { id: "PLX-HR-OFF-2026-STAMP-TEAL", letterType: "offer_letter", category: "recruitment", subject: "Full-Time Job Offer Letter", recipient: "Synthetic Candidate A", isIssued: true, expectedStamp: "teal", token: "a1b2c3d4e5f60718293a4b5c6d7e8f90", bodyLines: ["Dear Synthetic Candidate A,", "We are pleased to offer you the position of Senior Engineer at PROLX (SMC-PRIVATE) LIMITED."] },
    { id: "LTR-2026-STAMP-RED", letterType: "warning_letter", category: "disciplinary", subject: "First Written Warning Letter", recipient: "Synthetic Staff B", isIssued: true, expectedStamp: "red", token: "b1b2c3d4e5f60718293a4b5c6d7e8f91", bodyLines: ["Dear Synthetic Staff B,", "This formal warning documents verified attendance policy concerns requiring corrective action."] },
    { id: "PLX-AGR-2026-STAMP-SEAL", letterType: "partnership_agreement", category: "commercial", subject: "Project-Specific Partnership Agreement", recipient: "Synthetic Partner C", isIssued: true, expectedStamp: "seal", token: "c1b2c3d4e5f60718293a4b5c6d7e8f92", bodyLines: Array.from({ length: 42 }, (_, i) => `Clause ${i + 1}: Parties agree to execute the project collaboration under transparent governance.`) },
    { id: "LTR-2026-TEST-DRAFT", letterType: "offer_letter", category: "recruitment", subject: "Offer Letter (Draft)", recipient: "Synthetic Draft D", isIssued: false, expectedStamp: null, token: null, bodyLines: ["Unapproved draft document — must NOT contain an official stamp."] },
  ];

  for (const c of cases) {
    const res = await renderStampedPdf(c);
    assert.equal(res.stampVariant, c.expectedStamp);
    assert.equal(Buffer.from(res.arr.slice(0, 5)).toString("ascii"), "%PDF-");
    assert.equal(res.sha256.length, 64);

    if (c.isIssued) {
      // Issued PDF with embedded stamp PNG is substantially larger than draft without stamp
      assert.ok(res.arr.byteLength > 50000, `Issued PDF ${c.id} should contain embedded stamp & QR`);
    }

    if (c.id === "PLX-AGR-2026-STAMP-SEAL") {
      assert.ok(res.pages >= 2, "Long agreement should span multiple pages");
    }

    await fs.writeFile(path.join(OUT_DIR, `PROLX_${c.id}.pdf`), res.arr);

    // Tamper check
    const tampered = new Uint8Array(res.arr);
    tampered[tampered.length - 10] ^= 0xff;
    assert.notEqual(crypto.createHash("sha256").update(tampered).digest("hex"), res.sha256);
  }
});

test("Generates valid DOCX editable export with embedded Prolx logo & official stamp", async () => {
  const logoBuf = await fs.readFile(path.join(process.cwd(), "public", "brand", "prolx.png"));
  const stampBuf = await fs.readFile(path.join(process.cwd(), "public", STAMPS.teal.slice(1)));

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ children: [new ImageRun({ data: logoBuf, transformation: { width: 130, height: 40 }, type: "png" })] }),
          new Paragraph({ children: [new TextRun({ text: "PROLX (SMC-PRIVATE) LIMITED", bold: true })] }),
          new Paragraph({ children: [new TextRun({ text: "Editable Copy — Authoritative record is the issued PDF" })] }),
          new Paragraph({ children: [new ImageRun({ data: stampBuf, transformation: { width: 126, height: 84 }, type: "png" })] }),
        ],
      },
    ],
  });
  const buf = await Packer.toBuffer(doc);
  assert.ok(buf.byteLength > 50000);
  assert.equal(buf.slice(0, 2).toString("ascii"), "PK");
});
