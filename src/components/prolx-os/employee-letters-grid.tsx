"use client";

import { useState } from "react";
import { Download, ExternalLink, Eye, FileText } from "lucide-react";
import { A4DocumentPreview } from "@/components/prolx-os/a4-document-preview";
import { EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  generateCorporateLetterPDF,
  type BrandingConfig,
} from "@/lib/prolx-os/letter-export";
import { OFFICIAL_STAMP_PATHS } from "@/lib/prolx-os/letter-stamps";

export type UserIssuedLetterRow = {
  id: string;
  subject: string;
  letter_type: string;
  category?: string | null;
  recipient_name: string;
  recipient_email?: string | null;
  content?: Record<string, string> | null;
  approval_status: string | null;
  issued_at: string | null;
  verification_token: string | null;
  branding_snapshot?: Partial<BrandingConfig> | null;
};

const DEFAULT_BRANDING: BrandingConfig = {
  registered_legal_name: "PROLX (SMC-PRIVATE) LIMITED",
  public_brand_name: "Prolx Limited",
  logo_url: "/brand/prolx.png",
  official_email: "hello@prolx.cloud",
  website: "https://prolx.cloud",
  verification_base_url: "https://prolx.cloud",
  stamp_red_url: OFFICIAL_STAMP_PATHS.red,
  stamp_teal_url: OFFICIAL_STAMP_PATHS.teal,
  stamp_seal_url: OFFICIAL_STAMP_PATHS.seal,
  stamp_mode: "auto",
  default_footer_text: "PROLX (SMC-PRIVATE) LIMITED | hello@prolx.cloud | prolx.cloud",
};

export function EmployeeLettersGrid({ letters }: { letters: UserIssuedLetterRow[] }) {
  const [viewing, setViewing] = useState<UserIssuedLetterRow | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const resolveBranding = (ltr: UserIssuedLetterRow): BrandingConfig => ({
    ...DEFAULT_BRANDING,
    ...(ltr.branding_snapshot || {}),
  });

  const handleDownload = async (ltr: UserIssuedLetterRow) => {
    setDownloadingId(ltr.id);
    try {
      const { blob, filename } = await generateCorporateLetterPDF({
        letterId: ltr.id,
        letterType: ltr.letter_type,
        category: ltr.category || undefined,
        recipientName: ltr.recipient_name,
        recipientEmail: ltr.recipient_email,
        subject: ltr.subject,
        content: ltr.content || {},
        date: ltr.content?.date || (ltr.issued_at ? ltr.issued_at.slice(0, 10) : new Date().toISOString().slice(0, 10)),
        approvalStatus: ltr.approval_status || "issued",
        verificationToken: ltr.verification_token,
        branding: resolveBranding(ltr),
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloadingId(null);
    }
  };

  if (letters.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title="No corporate letters issued yet"
        description="Officially issued employment letters and agreements will appear here automatically."
      />
    );
  }

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        {letters.map((ltr) => (
          <div key={ltr.id} className="flex flex-col justify-between rounded-xl border bg-muted/20 p-4">
            <div>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold text-foreground">{ltr.subject}</h3>
                <StatusBadge status={ltr.approval_status || "issued"} />
              </div>
              <p className="mt-1 font-mono text-xs text-muted-foreground">Ref: {ltr.id}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Category: {(ltr.category || "general").replace(/_/g, " ")} · Issued:{" "}
                {ltr.issued_at ? new Date(ltr.issued_at).toLocaleDateString("en-GB") : "—"}
              </p>
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setViewing(ltr)}>
                <Eye size={12} className="mr-1.5" />
                View
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={downloadingId === ltr.id}
                onClick={() => handleDownload(ltr)}
              >
                <Download size={12} className="mr-1.5" />
                {downloadingId === ltr.id ? "Generating..." : "PDF"}
              </Button>
              {ltr.verification_token && (
                <Button asChild variant="outline" size="sm">
                  <a href={`/verify/letter/${ltr.verification_token}`} target="_blank" rel="noreferrer">
                    Verify
                    <ExternalLink size={12} className="ml-1.5" />
                  </a>
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          {viewing && (
            <>
              <DialogHeader>
                <DialogTitle>{viewing.id} · {viewing.subject}</DialogTitle>
                <DialogDescription>
                  Status: {(viewing.approval_status || "issued").toUpperCase()}
                </DialogDescription>
              </DialogHeader>
              <A4DocumentPreview
                input={{
                  letterId: viewing.id,
                  letterType: viewing.letter_type,
                  category: viewing.category || undefined,
                  recipientName: viewing.recipient_name,
                  recipientEmail: viewing.recipient_email,
                  subject: viewing.subject,
                  content: viewing.content || {},
                  date: viewing.content?.date || (viewing.issued_at ? viewing.issued_at.slice(0, 10) : ""),
                  approvalStatus: viewing.approval_status || "issued",
                  verificationToken: viewing.verification_token,
                  branding: resolveBranding(viewing),
                }}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => handleDownload(viewing)}>
                  <Download size={13} className="mr-1.5" /> Download PDF
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

