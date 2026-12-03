"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileCheck,
  FileText,
  Lock,
  Mail,
  Plus,
  Search,
  Send,
  Settings,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  createLetterV2,
  getCorporateLettersData,
  saveBrandingSettingsV2,
  sendLetterEmailV2,
  transitionLetterV2,
  updateLetterDraftV2,
} from "@/app/dashboard/workspaces/letter-actions-v2";
import { A4DocumentPreview } from "@/components/prolx-os/a4-document-preview";
import { EmptyState, MetricCard, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  generateCorporateLetterDOCX,
  generateCorporateLetterPDF,
  type BrandingConfig,
} from "@/lib/prolx-os/letter-export";
import {
  OFFICIAL_STAMP_PATHS,
  type StampMode,
} from "@/lib/prolx-os/letter-stamps";
import {
  calculateServiceDuration,
  getTemplateByKey,
  LETTER_CATEGORY_LABELS,
  LETTER_TEMPLATES,
  type LetterCategory,
  type LetterTemplateDef,
} from "@/lib/prolx-os/letter-templates";
import { cn } from "@/lib/utils";

type DocCenterTab =
  | "overview"
  | "all"
  | "templates"
  | "drafts"
  | "pending"
  | "issued"
  | "verification"
  | "branding";

interface LetterRecord {
  id: string;
  letter_type: string;
  category?: string;
  recipient_id: string | null;
  recipient_type?: string;
  recipient_name: string;
  recipient_email?: string | null;
  subject: string;
  content: Record<string, string>;
  status: string;
  approval_status?: string;
  requires_ceo_approval?: boolean;
  verification_token?: string | null;
  verification_level?: string;
  created_at: string;
  issued_at?: string | null;
}

interface RecipientOption {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string;
  designation: string | null;
}

export function CorporateLetterCenter({
  orgId,
  workspace,
}: {
  orgId: string;
  workspace: string;
}) {
  const [tab, setTab] = useState<DocCenterTab>("overview");
  const [loading, setLoading] = useState(true);
  const [letters, setLetters] = useState<LetterRecord[]>([]);
  const [branding, setBranding] = useState<BrandingConfig>({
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
  });
  const [recipients, setRecipients] = useState<RecipientOption[]>([]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Wizard state
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingLetterId, setEditingLetterId] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [tplSearch, setTplSearch] = useState("");
  const [tplCategory, setTplCategory] = useState<string>("all");
  const [selectedTpl, setSelectedTpl] = useState<LetterTemplateDef>(LETTER_TEMPLATES[0]);
  const [recipientType, setRecipientType] = useState("employee");
  const [recipientId, setRecipientId] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientEmail, setRecipientEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState<Record<string, string>>({
    date: new Date().toISOString().slice(0, 10),
  });

  // Preview modal state
  const [previewLetter, setPreviewLetter] = useState<LetterRecord | null>(null);
  const [emailModalLetter, setEmailModalLetter] = useState<LetterRecord | null>(null);
  const [sendToEmail, setSendToEmail] = useState("");
  const [verifyInput, setVerifyInput] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getCorporateLettersData(orgId, workspace);
      if (res.error) {
        setFeedback({ type: "err", text: res.error });
      }
      if (res.letters) setLetters(res.letters as LetterRecord[]);
      if (res.branding) setBranding(res.branding as BrandingConfig);
      if (res.recipients) setRecipients(res.recipients);
    } finally {
      setLoading(false);
    }
  }, [orgId, workspace]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const normalizedLetters = useMemo(() => {
    return letters.map((l) => ({
      ...l,
      effectiveStatus: l.approval_status || (l.status === "sent" ? "issued" : "draft"),
    }));
  }, [letters]);

  const filteredLetters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return normalizedLetters.filter((l) => {
      if (tab === "drafts" && !["draft", "changes_requested"].includes(l.effectiveStatus)) return false;
      if (tab === "pending" && l.effectiveStatus !== "pending_approval") return false;
      if (tab === "issued" && !["issued", "revoked", "superseded"].includes(l.effectiveStatus)) return false;
      if (categoryFilter !== "all" && (l.category || "general") !== categoryFilter) return false;
      if (!q) return true;
      return (
        l.id.toLowerCase().includes(q) ||
        l.recipient_name.toLowerCase().includes(q) ||
        l.subject.toLowerCase().includes(q) ||
        l.letter_type.toLowerCase().includes(q)
      );
    });
  }, [normalizedLetters, tab, categoryFilter, search]);

  const stats = useMemo(() => {
    return {
      total: normalizedLetters.length,
      drafts: normalizedLetters.filter((l) => ["draft", "changes_requested"].includes(l.effectiveStatus)).length,
      pending: normalizedLetters.filter((l) => l.effectiveStatus === "pending_approval").length,
      issued: normalizedLetters.filter((l) => l.effectiveStatus === "issued").length,
    };
  }, [normalizedLetters]);

  const startWizard = (tpl?: LetterTemplateDef, existing?: LetterRecord) => {
    if (existing) {
      const found = getTemplateByKey(existing.letter_type) || LETTER_TEMPLATES[LETTER_TEMPLATES.length - 1];
      setSelectedTpl(found);
      setEditingLetterId(existing.id);
      setRecipientType(existing.recipient_type || "employee");
      setRecipientId(existing.recipient_id || "");
      setRecipientName(existing.recipient_name);
      setRecipientEmail(existing.recipient_email || "");
      setSubject(existing.subject);
      setContent(existing.content || { date: new Date().toISOString().slice(0, 10) });
      setStep(3);
    } else {
      const chosen = tpl || LETTER_TEMPLATES[0];
      setSelectedTpl(chosen);
      setEditingLetterId(null);
      setRecipientType("employee");
      setRecipientId("");
      setRecipientName("");
      setRecipientEmail("");
      setSubject(chosen.name);
      setContent({ date: new Date().toISOString().slice(0, 10) });
      setStep(tpl ? 2 : 1);
    }
    setWizardOpen(true);
  };

  const handleSaveDraft = async () => {
    if (!recipientName.trim()) {
      setFeedback({ type: "err", text: "Recipient name is required." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (editingLetterId) {
        const res = await updateLetterDraftV2({
          letterId: editingLetterId,
          subject: subject || selectedTpl.name,
          recipientName,
          recipientEmail,
          content,
        });
        if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to update draft." });
        else {
          setWizardOpen(false);
          setFeedback({ type: "ok", text: `Updated draft ${editingLetterId}.` });
          await loadData();
        }
      } else {
        const res = await createLetterV2({
          orgId,
          workspace,
          letterType: selectedTpl.key,
          category: selectedTpl.category,
          referencePrefix: selectedTpl.referencePrefix,
          isRestricted: Boolean(selectedTpl.isRestricted),
          requiresCeoApproval: Boolean(selectedTpl.requiresCeoApproval),
          verificationLevel: selectedTpl.verificationLevel,
          recipientId: recipientId || null,
          recipientType,
          recipientName,
          recipientEmail,
          subject: subject || selectedTpl.name,
          content,
        });
        if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to create draft." });
        else {
          setWizardOpen(false);
          setFeedback({ type: "ok", text: `Created draft ${(res.letter as LetterRecord)?.id || ""}.` });
          await loadData();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (
    letter: LetterRecord,
    action: "submit_for_approval" | "request_changes" | "approve" | "issue" | "revoke"
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      let artifactHash: string | null = null;
      if (action === "issue") {
        const pdfRes = await generateCorporateLetterPDF({
          letterId: letter.id,
          letterType: letter.letter_type,
          recipientName: letter.recipient_name,
          recipientEmail: letter.recipient_email,
          subject: letter.subject,
          content: letter.content || {},
          date: letter.content?.date || new Date(letter.created_at).toLocaleDateString("en-GB"),
          approvalStatus: "issued",
          verificationToken: letter.verification_token || "pending",
          branding,
        });
        artifactHash = pdfRes.sha256;
      }

      const res = await transitionLetterV2({
        orgId,
        workspace,
        letterId: letter.id,
        action,
        artifactHash,
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Action failed." });
      else {
        setFeedback({ type: "ok", text: `Document ${letter.id}: ${action.replace(/_/g, " ")} completed.` });
        await loadData();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPDF = async (letter: LetterRecord) => {
    const status = letter.approval_status || (letter.status === "sent" ? "issued" : "draft");
    const { blob, filename } = await generateCorporateLetterPDF({
      letterId: letter.id,
      letterType: letter.letter_type,
      category: letter.category,
      recipientName: letter.recipient_name,
      recipientEmail: letter.recipient_email,
      subject: letter.subject,
      content: letter.content || {},
      date: letter.content?.date || new Date(letter.created_at).toLocaleDateString("en-GB"),
      approvalStatus: status,
      verificationToken: letter.verification_token,
      branding,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDOCX = async (letter: LetterRecord) => {
    const status = letter.approval_status || (letter.status === "sent" ? "issued" : "draft");
    const { blob, filename } = await generateCorporateLetterDOCX({
      letterId: letter.id,
      letterType: letter.letter_type,
      category: letter.category,
      recipientName: letter.recipient_name,
      recipientEmail: letter.recipient_email,
      subject: letter.subject,
      content: letter.content || {},
      date: letter.content?.date || new Date(letter.created_at).toLocaleDateString("en-GB"),
      approvalStatus: status,
      verificationToken: letter.verification_token,
      branding,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailModalLetter) return;
    setBusy(true);
    try {
      const res = await sendLetterEmailV2({
        orgId,
        letterId: emailModalLetter.id,
        recipientEmail: sendToEmail,
        subject: `${emailModalLetter.subject} (${emailModalLetter.id})`,
      });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Email failed." });
      else {
        setEmailModalLetter(null);
        setFeedback({ type: "ok", text: `Document sent to ${sendToEmail}.` });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await saveBrandingSettingsV2({ orgId, ...branding });
      if (!res.ok) setFeedback({ type: "err", text: res.error || "Failed to save branding." });
      else setFeedback({ type: "ok", text: "Branding settings saved." });
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: DocCenterTab; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "all", label: "All Letters" },
    { id: "templates", label: "Template Library" },
    { id: "drafts", label: "Drafts" },
    { id: "pending", label: "Pending Approval" },
    { id: "issued", label: "Issued Documents" },
    { id: "verification", label: "Verification" },
    { id: "branding", label: "Branding & Settings" },
  ];

  return (
    <div className="space-y-5">
      {/* Sub-tabs + Generate CTA */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5 rounded-xl border bg-card p-1.5 shadow-sm">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                tab === t.id
                  ? "bg-[#008C83] text-white shadow-sm"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <Button onClick={() => startWizard()} className="bg-[#008C83] text-white hover:bg-[#00756D]">
          <Plus size={15} className="mr-1.5" />
          Generate Document
        </Button>
      </div>

      {feedback && (
        <div
          className={cn(
            "flex items-center gap-2 rounded-xl border px-4 py-3 text-sm",
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
              : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          )}
        >
          {feedback.type === "ok" ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* TAB: OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard label="Total Documents" value={stats.total} icon={FileText} accent="brand" />
            <MetricCard label="Drafts" value={stats.drafts} icon={Edit3} accent="hr" />
            <MetricCard label="Pending Approval" value={stats.pending} icon={ShieldCheck} accent="warning" />
            <MetricCard label="Issued Documents" value={stats.issued} icon={FileCheck} accent="attendance" />
          </div>

          <div className="rounded-2xl border bg-card p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">Quick Template Categories ({LETTER_TEMPLATES.length} templates)</h3>
              <Button size="sm" variant="ghost" onClick={() => setTab("templates")}>
                Browse All →
              </Button>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              {(Object.keys(LETTER_CATEGORY_LABELS) as LetterCategory[]).map((cat) => {
                const count = LETTER_TEMPLATES.filter((t) => t.category === cat).length;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setTplCategory(cat);
                      setTab("templates");
                    }}
                    className="rounded-xl border p-3 text-left transition-colors hover:border-[#008C83] hover:bg-muted/30"
                  >
                    <p className="text-xs font-semibold text-foreground">{LETTER_CATEGORY_LABELS[cat]}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{count} templates</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: TEMPLATE LIBRARY */}
      {tab === "templates" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={tplSearch}
                onChange={(e) => setTplSearch(e.target.value)}
                placeholder="Search templates..."
                className="w-full rounded-xl border bg-card py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={tplCategory}
              onChange={(e) => setTplCategory(e.target.value)}
              className="rounded-xl border bg-card px-3 py-2 text-xs"
            >
              <option value="all">All Categories</option>
              {(Object.keys(LETTER_CATEGORY_LABELS) as LetterCategory[]).map((c) => (
                <option key={c} value={c}>{LETTER_CATEGORY_LABELS[c]}</option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {LETTER_TEMPLATES.filter(
              (t) =>
                (tplCategory === "all" || t.category === tplCategory) &&
                (!tplSearch.trim() ||
                  t.name.toLowerCase().includes(tplSearch.toLowerCase()) ||
                  t.description.toLowerCase().includes(tplSearch.toLowerCase()))
            ).map((t) => (
              <div key={t.key} className="flex flex-col justify-between rounded-2xl border bg-card p-4 shadow-sm">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-[#008C83] dark:bg-teal-950/50">
                      {LETTER_CATEGORY_LABELS[t.category]}
                    </span>
                    {t.isRestricted && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                        <Lock size={10} /> {t.requiresCeoApproval ? "CEO Approval" : "Restricted"}
                      </span>
                    )}
                  </div>
                  <h4 className="mt-2.5 text-sm font-semibold text-foreground">{t.name}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">{t.description}</p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t pt-3">
                  <span className="font-mono text-[11px] text-muted-foreground">{t.referencePrefix}</span>
                  <Button size="sm" variant="outline" onClick={() => startWizard(t)}>
                    Use Template
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TABS: ALL / DRAFTS / PENDING / ISSUED */}
      {["all", "drafts", "pending", "issued"].includes(tab) && (
        <div className="rounded-2xl border bg-card shadow-sm">
          <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ref, recipient, subject..."
                className="w-full rounded-xl border bg-background py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border bg-background px-3 py-2 text-xs"
            >
              <option value="all">All Categories</option>
              {(Object.keys(LETTER_CATEGORY_LABELS) as LetterCategory[]).map((c) => (
                <option key={c} value={c}>{LETTER_CATEGORY_LABELS[c]}</option>
              ))}
            </select>
          </div>

          {loading ? (
            <div className="p-6 text-xs text-muted-foreground">Loading corporate documents...</div>
          ) : filteredLetters.length === 0 ? (
            <div className="p-6">
              <EmptyState icon={FileText} title="No matching documents" description="Create a new document or adjust your filters." />
            </div>
          ) : (
            <div className="divide-y">
              {filteredLetters.map((l) => (
                <div key={l.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#008C83]">{l.id}</span>
                      <span className="text-sm font-semibold text-foreground">{l.subject}</span>
                      <StatusBadge status={l.effectiveStatus} />
                      {l.requires_ceo_approval && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">CEO Auth</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Recipient: <strong className="text-foreground">{l.recipient_name}</strong> · Type: {l.letter_type.replace(/_/g, " ")} · Created {new Date(l.created_at).toLocaleDateString("en-GB")}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => setPreviewLetter(l)}>
                      Preview
                    </Button>
                    {["draft", "changes_requested"].includes(l.effectiveStatus) && (
                      <>
                        <Button size="sm" variant="outline" onClick={() => startWizard(undefined, l)}>
                          Edit
                        </Button>
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => handleTransition(l, "submit_for_approval")}>
                          Submit
                        </Button>
                      </>
                    )}
                    {l.effectiveStatus === "pending_approval" && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => handleTransition(l, "approve")}>
                        Approve
                      </Button>
                    )}
                    {["draft", "pending_approval", "approved"].includes(l.effectiveStatus) && (
                      <Button size="sm" className="bg-[#008C83] text-white hover:bg-[#00756D]" disabled={busy} onClick={() => handleTransition(l, "issue")}>
                        Issue
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => handleDownloadPDF(l)}>
                      <Download size={13} className="mr-1" /> PDF
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleDownloadDOCX(l)}>
                      DOCX
                    </Button>
                    {l.effectiveStatus === "issued" && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSendToEmail(l.recipient_email || "");
                            setEmailModalLetter(l);
                          }}
                        >
                          <Mail size={13} className="mr-1" /> Email
                        </Button>
                        {l.verification_token && (
                          <Button asChild size="sm" variant="ghost">
                            <a href={`/verify/letter/${l.verification_token}`} target="_blank" rel="noreferrer">
                              <ExternalLink size={13} />
                            </a>
                          </Button>
                        )}
                        <Button size="sm" variant="outline" disabled={busy} onClick={() => handleTransition(l, "revoke")}>
                          <XCircle size={13} className="mr-1" /> Revoke
                        </Button>
                      </>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      title="Duplicate as New Draft"
                      onClick={() =>
                        startWizard(getTemplateByKey(l.letter_type), {
                          ...l,
                          id: "",
                          approval_status: "draft",
                        })
                      }
                    >
                      <Copy size={13} />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: VERIFICATION */}
      {tab === "verification" && (
        <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <h3 className="text-sm font-semibold text-foreground">Verify Issued Company Letter</h3>
          <p className="text-xs text-muted-foreground">
            Enter a verification token from a letter QR code to open the public verification page.
          </p>
          <div className="flex max-w-md gap-2">
            <input
              type="text"
              value={verifyInput}
              onChange={(e) => setVerifyInput(e.target.value)}
              placeholder="Paste verification token..."
              className="flex-1 rounded-xl border bg-background px-3 py-2 text-xs font-mono"
            />
            <Button
              size="sm"
              className="bg-[#008C83] text-white"
              disabled={!verifyInput.trim()}
              onClick={() => window.open(`/verify/letter/${encodeURIComponent(verifyInput.trim())}`, "_blank")}
            >
              Verify
            </Button>
          </div>
        </div>
      )}

      {/* TAB: BRANDING & SETTINGS */}
      {tab === "branding" && (
        <form onSubmit={handleSaveBranding} className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Settings size={16} className="text-[#008C83]" />
              Corporate Letterhead & Branding Settings
            </h3>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            Note: Dedicated <code>PROLX_LIMITED_dark_gray_transparent.png</code> assets were not found in <code>public/</code>. Currently using <code>{branding.logo_url}</code>. Upload official PNG assets to <code>public/brand/</code> and update the Logo URL below when ready.
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Registered Legal Company Name</label>
              <input
                type="text"
                value={branding.registered_legal_name}
                onChange={(e) => setBranding({ ...branding, registered_legal_name: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Public Brand Name</label>
              <input
                type="text"
                value={branding.public_brand_name}
                onChange={(e) => setBranding({ ...branding, public_brand_name: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Letterhead Logo Path / URL</label>
              <input
                type="text"
                value={branding.logo_url}
                onChange={(e) => setBranding({ ...branding, logo_url: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Official Email</label>
              <input
                type="email"
                value={branding.official_email}
                onChange={(e) => setBranding({ ...branding, official_email: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Website</label>
              <input
                type="text"
                value={branding.website}
                onChange={(e) => setBranding({ ...branding, website: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Verification Base URL</label>
              <input
                type="text"
                value={branding.verification_base_url || branding.website}
                onChange={(e) => setBranding({ ...branding, verification_base_url: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Footer Text</label>
              <input
                type="text"
                value={branding.default_footer_text}
                onChange={(e) => setBranding({ ...branding, default_footer_text: e.target.value })}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="border-t pt-4 space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="text-xs font-semibold text-foreground">Official Prolx Limited Stamp Configuration</h4>
                <p className="text-[11px] text-muted-foreground">Applied automatically to issued documents only (never on unapproved drafts).</p>
              </div>
              <select
                value={branding.stamp_mode || "auto"}
                onChange={(e) => setBranding({ ...branding, stamp_mode: e.target.value as StampMode })}
                className="rounded-xl border bg-background px-3 py-2 text-xs font-semibold"
              >
                <option value="auto">Auto-select by Document Category (Recommended)</option>
                <option value="teal">Always Teal Official HR Stamp</option>
                <option value="seal">Always Full-Color Official Seal</option>
                <option value="red">Always Red Disciplinary Stamp</option>
                <option value="none">Disable Stamps</option>
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { key: "stamp_red_url" as const, label: "Red Stamp (Disciplinary)", val: branding.stamp_red_url || OFFICIAL_STAMP_PATHS.red },
                { key: "stamp_teal_url" as const, label: "Teal Stamp (HR & Employment)", val: branding.stamp_teal_url || OFFICIAL_STAMP_PATHS.teal },
                { key: "stamp_seal_url" as const, label: "Full-Color Official Seal (Corporate)", val: branding.stamp_seal_url || OFFICIAL_STAMP_PATHS.seal },
              ].map((s) => (
                <div key={s.key} className="rounded-xl border bg-muted/20 p-3 space-y-2">
                  <p className="text-[11px] font-semibold text-foreground">{s.label}</p>
                  <div className="flex h-20 items-center justify-center rounded-lg bg-white p-2 border">
                    <img src={encodeURI(s.val)} alt={s.label} className="max-h-16 object-contain" />
                  </div>
                  <input
                    type="text"
                    value={s.val}
                    onChange={(e) => setBranding({ ...branding, [s.key]: e.target.value })}
                    className="w-full rounded-lg border bg-background px-2 py-1 font-mono text-[10px]"
                  />
                </div>
              ))}
            </div>
          </div>
          <Button type="submit" disabled={busy} className="bg-[#008C83] text-white hover:bg-[#00756D]">
            Save Branding Settings
          </Button>
        </form>
      )}

      {/* GUIDED 4-STEP GENERATION WIZARD */}
      <Dialog open={wizardOpen} onOpenChange={setWizardOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{editingLetterId ? `Edit Draft ${editingLetterId}` : "Generate Corporate Document"}</DialogTitle>
            <DialogDescription>
              Step {step} of 4 · {step === 1 ? "Choose Template" : step === 2 ? "Select Recipient" : step === 3 ? "Configure Fields" : "A4 Letterhead Preview"}
            </DialogDescription>
          </DialogHeader>

          {step === 1 && (
            <div className="grid gap-2.5 sm:grid-cols-2">
              {LETTER_TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => {
                    setSelectedTpl(t);
                    setSubject(t.name);
                    setStep(2);
                  }}
                  className="rounded-xl border p-3 text-left hover:border-[#008C83] hover:bg-muted/30"
                >
                  <p className="text-xs font-semibold text-foreground">{t.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{t.description}</p>
                </button>
              ))}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Recipient Category</label>
                  <select value={recipientType} onChange={(e) => setRecipientType(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm">
                    <option value="employee">Existing Employee</option>
                    <option value="applicant">Job Applicant</option>
                    <option value="intern">Intern / Trainee</option>
                    <option value="contractor">Contractor / Freelancer</option>
                    <option value="client">Client</option>
                    <option value="external">External Contact (No Account)</option>
                    <option value="company">Company Recipient</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Select Existing Profile (Optional)</label>
                  <select
                    value={recipientId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setRecipientId(id);
                      const found = recipients.find((r) => r.id === id);
                      if (found) {
                        setRecipientName(found.full_name || found.email || "");
                        setRecipientEmail(found.email || "");
                        if (found.designation && !content.position) {
                          setContent((prev) => ({ ...prev, position: found.designation || "" }));
                        }
                      }
                    }}
                    className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Manual External Entry</option>
                    {recipients.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.full_name || r.email} ({r.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Recipient Full Name *</label>
                  <input type="text" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Recipient Email (Optional)</label>
                  <input type="email" value={recipientEmail} onChange={(e) => setRecipientEmail(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" />
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>Back</Button>
                <Button type="button" className="bg-[#008C83] text-white" disabled={!recipientName.trim()} onClick={() => setStep(3)}>Next: Configure</Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Document Subject *</label>
                <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full rounded-xl border bg-background px-3 py-2 text-sm" required />
              </div>

              {selectedTpl.key === "experience_letter" && content.joining_date && (
                <div className="rounded-xl border bg-teal-50/70 px-3 py-2 text-xs text-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
                  Calculated Service Duration: <strong>{calculateServiceDuration(content.joining_date, content.leaving_date) || "Enter valid dates"}</strong>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {selectedTpl.fields.map((f) => (
                  <div key={f.key} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
                    <label className="mb-1 block text-xs font-semibold">
                      {f.label} {f.required ? "*" : ""}
                    </label>
                    {f.type === "textarea" ? (
                      <textarea
                        rows={3}
                        value={content[f.key] || ""}
                        onChange={(e) => setContent({ ...content, [f.key]: e.target.value })}
                        className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                      />
                    ) : f.type === "select" ? (
                      <select
                        value={content[f.key] || ""}
                        onChange={(e) => setContent({ ...content, [f.key]: e.target.value })}
                        className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                      >
                        <option value="">Select...</option>
                        {(f.options || []).map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={f.type}
                        value={content[f.key] || ""}
                        onChange={(e) => setContent({ ...content, [f.key]: e.target.value })}
                        className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                      />
                    )}
                  </div>
                ))}
              </div>
              <div className="flex justify-between pt-2">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>Back</Button>
                <Button type="button" className="bg-[#008C83] text-white" onClick={() => setStep(4)}>Next: A4 Preview</Button>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <A4DocumentPreview
                input={{
                  letterId: editingLetterId || "DRAFT-PREVIEW",
                  letterType: selectedTpl.key,
                  category: selectedTpl.category,
                  recipientName: recipientName || "Recipient Name",
                  recipientEmail,
                  subject: subject || selectedTpl.name,
                  content,
                  date: content.date || new Date().toISOString().slice(0, 10),
                  approvalStatus: "draft",
                  branding,
                }}
              />

              <div className="flex justify-between">
                <Button type="button" variant="outline" onClick={() => setStep(3)}>Back to Edit</Button>
                <Button type="button" disabled={busy} className="bg-[#008C83] text-white hover:bg-[#00756D]" onClick={handleSaveDraft}>
                  {busy ? "Saving..." : editingLetterId ? "Save Draft Changes" : "Save as Draft"}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* PREVIEW EXISTING LETTER MODAL */}
      <Dialog open={!!previewLetter} onOpenChange={(o) => !o && setPreviewLetter(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
          {previewLetter && (
            <>
              <DialogHeader>
                <DialogTitle>{previewLetter.id} · {previewLetter.subject}</DialogTitle>
                <DialogDescription>
                  Recipient: {previewLetter.recipient_name} · Status: {previewLetter.approval_status || previewLetter.status}
                </DialogDescription>
              </DialogHeader>
              <A4DocumentPreview
                input={{
                  letterId: previewLetter.id,
                  letterType: previewLetter.letter_type,
                  category: previewLetter.category,
                  recipientName: previewLetter.recipient_name,
                  recipientEmail: previewLetter.recipient_email,
                  subject: previewLetter.subject,
                  content: previewLetter.content || {},
                  date: previewLetter.content?.date || previewLetter.created_at,
                  approvalStatus: previewLetter.approval_status || (previewLetter.status === "sent" ? "issued" : "draft"),
                  verificationToken: previewLetter.verification_token,
                  branding,
                }}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* EMAIL DELIVERY MODAL */}
      <Dialog open={!!emailModalLetter} onOpenChange={(o) => !o && setEmailModalLetter(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send Issued Letter by Email</DialogTitle>
            <DialogDescription>
              Send {emailModalLetter?.id} with a secure verification link.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSendEmail} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">Recipient Email</label>
              <input
                type="email"
                value={sendToEmail}
                onChange={(e) => setSendToEmail(e.target.value)}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEmailModalLetter(null)}>Cancel</Button>
              <Button type="submit" disabled={busy} className="bg-[#008C83] text-white">
                <Send size={13} className="mr-1.5" /> Send Email
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

