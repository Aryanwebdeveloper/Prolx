"use client";

import { useState } from "react";
import Link from "next/link";
import { Award, ExternalLink, KeyRound, Mail, ShieldCheck, User } from "lucide-react";
import { EmployeeLettersGrid, type UserIssuedLetterRow } from "@/components/prolx-os/employee-letters-grid";
import { ProfilePhotoUploader } from "@/components/prolx-os/profile-photo-cropper";
import { EmptyState, StatusBadge } from "@/components/prolx-os/ui-primitives";
import { Button } from "@/components/ui/button";
import { formatRoleLabel } from "@/lib/prolx-os/workspaces";

export type { UserIssuedLetterRow };

export type UserCertificateRow = {
  id: string;
  title: string;
  recipient_name: string;
  issue_date: string;
  expiry_date: string | null;
  status: string;
  category: string | null;
};

export function ProfileSection({
  fullName,
  email,
  avatarUrl,
  role,
  status,
  departmentName,
  designation,
  employeeCode,
  certificates,
  issuedLetters = [],
}: {
  fullName: string | null;
  email: string | null;
  avatarUrl?: string | null;
  role: string;
  status: string;
  departmentName?: string | null;
  designation?: string | null;
  employeeCode?: string | null;
  certificates: UserCertificateRow[];
  issuedLetters?: UserIssuedLetterRow[];
}) {
  const displayName = fullName || email || "Prolx Member";
  const [liveAvatar, setLiveAvatar] = useState<string | null | undefined>(avatarUrl);

  return (
    <div className="space-y-6">
      {/* Profile Identity Card */}
      <section className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <ProfilePhotoUploader
              name={displayName}
              currentUrl={liveAvatar}
              onUpdated={(newUrl) => setLiveAvatar(newUrl)}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold text-foreground">{displayName}</h2>
                <StatusBadge status={status} />
                {employeeCode && (
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-medium text-foreground">
                    {employeeCode}
                  </span>
                )}
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                {email && (
                  <span className="inline-flex items-center gap-1.5">
                    <Mail size={14} aria-hidden="true" />
                    {email}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} aria-hidden="true" />
                  {designation || formatRoleLabel(role)}
                </span>
                {departmentName && (
                  <span className="inline-flex items-center gap-1.5">
                    <User size={14} aria-hidden="true" />
                    {departmentName}
                  </span>
                )}
              </p>
            </div>
          </div>

          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/reset-password">
              <KeyRound size={14} className="mr-1.5" aria-hidden="true" />
              Change Password
            </Link>
          </Button>
        </div>
      </section>

      {/* Certificates */}
      <section className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-foreground">Issued Certificates</h2>
            <p className="text-xs text-muted-foreground">Verified Prolx Limited credentials associated with your account</p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/certificates">
              Verify Certificate
              <ExternalLink size={13} className="ml-1.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>

        {certificates.length === 0 ? (
          <EmptyState
            icon={Award}
            title="No certificates issued yet"
            description="Certificates issued to your account will appear here."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {certificates.map((cert) => (
              <div key={cert.id} className="flex flex-col justify-between rounded-xl border bg-muted/20 p-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-foreground">{cert.title}</h3>
                    <StatusBadge status={cert.status} />
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">ID: {cert.id}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Issued: {cert.issue_date}
                    {cert.expiry_date ? ` · Expires: ${cert.expiry_date}` : ""}
                  </p>
                </div>
                <div className="mt-4 flex justify-end">
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/certificates/${encodeURIComponent(cert.id)}`}>
                      View Credential
                      <ExternalLink size={12} className="ml-1.5" aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Issued Corporate Letters */}
      <section className="rounded-2xl border bg-card p-6 shadow-sm">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-foreground">My Company Letters & Contracts</h2>
          <p className="text-xs text-muted-foreground">Official Prolx Limited employment letters and agreements issued to your account</p>
        </div>
        <EmployeeLettersGrid letters={issuedLetters} />
      </section>
    </div>
  );
}

