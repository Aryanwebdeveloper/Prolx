"use client";

import { useState } from "react";
import { Award, FileText } from "lucide-react";
import CertificateManagerPanel from "@/components/admin/certificate-manager-panel";
import { CorporateLetterCenter } from "@/components/prolx-os/corporate-letter-center";
import { cn } from "@/lib/utils";

type DocTab = "letters" | "certificates";

export function DocumentsHub({
  orgId,
  workspace,
  initialTab = "letters",
}: {
  orgId: string;
  workspace: string;
  allowAnnouncements?: boolean;
  initialTab?: DocTab;
}) {
  const [tab, setTab] = useState<DocTab>(initialTab);

  const tabs: { id: DocTab; label: string; icon: typeof FileText }[] = [
    { id: "letters", label: "Corporate Letters & Agreements", icon: FileText },
    { id: "certificates", label: "Certificates & Verification", icon: Award },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors",
                active
                  ? "bg-[#008C83] text-white shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Icon size={14} aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === "letters" && <CorporateLetterCenter orgId={orgId} workspace={workspace} />}
      {tab === "certificates" && <CertificateManagerPanel />}
    </div>
  );
}
