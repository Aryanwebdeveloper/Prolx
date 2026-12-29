// Prolx V5.1 Dynamic Application Form Builder & Answers Panel — Live Chrome Playwright Test
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const esbuild = require("esbuild");
const { chromium } = require("playwright-core");

const BASE = process.env.V5_BASE_URL || "http://127.0.0.1:3415";
const OUT = path.resolve("outputs/v51");
fs.mkdirSync(OUT, { recursive: true });

async function run() {
  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from "react";
        import { createRoot } from "react-dom/client";
        import { JobFormEditor } from "./src/components/prolx-os/recruitment/job-form-builder";
        import { CandidateProfileView } from "./src/components/prolx-os/recruitment/candidate-profile-drawer";

        const root = createRoot(document.getElementById("root"));
        window.renderView = (mode) => {
          if (mode === "builder") {
            root.render(
              <div className="max-w-6xl mx-auto p-4 sm:p-6">
                <JobFormEditor
                  initialJob={{
                    id: "f7d1bddd-5979-4c78-8681-f32e87966f98",
                    title: "Sales And Marketing",
                    type: "Internship",
                    department: "Marketing",
                    location: "BIC Aust",
                    compensation_type: "paid",
                    workplace_type: "on_site",
                    description: "Paid Sales & Marketing Internship.",
                    responsibilities: "Research local businesses\\nRun outreach calls",
                    requirements: "Strong communication",
                    application_deadline: "",
                    status: "Open",
                    rating_scale_max: 5,
                    application_form_config: null,
                    application_form_version: 1,
                    application_count: 3,
                  }}
                  initialTab="form"
                  onSave={async () => ({ ok: true })}
                  onCancel={() => {}}
                />
              </div>
            );
          } else if (mode === "answers") {
            root.render(
              <div className="max-w-6xl mx-auto p-4 sm:p-6">
                <CandidateProfileView
                  orgId="org-syn"
                  workspace="executive"
                  applicationId="app-v51-1"
                  currentUserId="user-ceo"
                  currentUserName="Aryan Waheed"
                  timezone="Asia/Karachi"
                  interviewers={[{ id: "user-ceo", name: "Aryan Waheed", email: "ceo@prolx.test" }]}
                  canManage={true}
                  onBack={() => {}}
                  onChanged={() => {}}
                />
              </div>
            );
          }
        };
      `,
      resolveDir: process.cwd(),
      loader: "tsx",
    },
    bundle: true,
    jsx: "automatic",
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "v51-stub",
        setup(api) {
          api.onResolve({ filter: /^(next\/navigation|@\/app\/recruitment-actions)$/ }, (args) => ({
            path: args.path,
            namespace: "stub",
          }));
          api.onLoad({ filter: /.*/, namespace: "stub" }, (args) => {
            if (args.path === "next/navigation") {
              return { contents: "export function useRouter(){ return { push(){}, refresh(){} }; }" };
            }
            return {
              contents: `
                export async function submitCareerApplicationAction(){ return { ok: true, receiptCode: "PLX-APP-SYNTH1" }; }
                export async function saveScorecardAction(){ return { ok: true, data: { id: "sc-1", version: 1, score_max: 5, saved_at: new Date().toISOString() } }; }
                export async function updateApplicationStageAction(){ return { ok: true }; }
                export async function scheduleInterviewAction(){ return { ok: true }; }
                export async function updateInterviewStatusAction(){ return { ok: true }; }
                export async function sendCandidateEmailAction(){ return { ok: true, status: "accepted" }; }
                export async function logWhatsAppLinkOpenedAction(){ return { ok: true }; }
                export async function getCandidateProfileAction(){
                  return {
                    error: null,
                    data: {
                      application: {
                        id: "app-v51-1",
                        receipt_code: "PLX-APP-9F2A11C0",
                        candidate_name: "Ayesha Dynamic",
                        candidate_email: null,
                        phone_e164: "+923001234567",
                        communication_preference: "whatsapp",
                        stage: "new",
                        job_title: "Sales And Marketing",
                        job_department: "Marketing",
                        submitted_at: "2026-12-29T10:30:00Z",
                        form_version: 2,
                        rating: null,
                        rating_max: 5,
                        answers_snapshot: [
                          { id: "std_full_name", key: "full_name", label: "Full name", type: "short_text", required: true, value: "Ayesha Dynamic", displayValue: "Ayesha Dynamic", answered: true },
                          { id: "std_phone", key: "phone", label: "Phone / WhatsApp", type: "phone", required: true, value: "+923001234567", displayValue: "+923001234567", answered: true },
                          { id: "q_onsite_havelian", key: "onsite_havelian", label: "Can you work on-site in Havelian?", type: "radio", required: true, value: "lets_discuss", displayValue: "Let's discuss", answered: true },
                          { id: "q_when_start", key: "when_can_you_start", label: "When can you start?", type: "date", required: false, value: null, displayValue: "", answered: false }
                        ]
                      },
                      job: { title: "Sales And Marketing", rating_scale_max: 5 },
                      cvSignedUrl: null,
                      interviews: [],
                      scorecards: [],
                      communications: [],
                      events: [{ id: "ev-1", summary: "Application submitted for Sales And Marketing (Ayesha Dynamic)", created_at: "2026-12-29T10:30:00Z" }],
                      emailConfigured: true
                    }
                  };
                }
              `,
            };
          });
        },
      },
    ],
  });

  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    p.on("dialog", (d) => d.accept());
    await p.goto(BASE + "/sign-in", { waitUntil: "load" });
    const cssUrls = await p.evaluate(() => [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => l.href));
    await p.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="bg-background text-foreground"><div id="root"></div></body></html>');
    for (const u of cssUrls) {
      await p.addStyleTag({ content: await (await p.request.get(u)).text() });
    }
    await p.evaluate(() => { window.process = { env: {} }; });
    await p.addScriptTag({ content: bundle.outputFiles[0].text });

    // 1. Render Form Builder on existing legacy job
    await p.evaluate(() => window.renderView("builder"));
    await p.getByText("Using previous application form:").waitFor();
    // Apply Sales & Marketing preset, then hide Email address
    await p.getByRole("button", { name: /Sales & Marketing preset/i }).click();
    await p.getByRole("group", { name: "Visibility for Email address" }).getByRole("button", { name: "hidden" }).click();
    await p.getByText(/Email is hidden/i).waitFor();
    await p.screenshot({ path: path.join(OUT, "form-builder-1440.png"), fullPage: true });
    console.log("PASS 1: Legacy job form builder loaded, preset applied, email hidden with non-blocking warning");

    // 2. Switch to Preview tab (Mobile 390px) -> confirm Email field is ABSENT and custom question is VISIBLE
    await p.getByRole("button", { name: /3\. Preview/i }).click();
    await p.getByRole("button", { name: /Mobile \(390px\)/i }).click();
    await p.getByText("Can you work on-site in Havelian?").first().waitFor();
    const hasEmailInput = await p.locator("[data-field-key='email']").count();
    assert.equal(hasEmailInput, 0, "Hidden email field must be completely absent from rendered preview form");
    await p.screenshot({ path: path.join(OUT, "form-preview-mobile-390.png"), fullPage: true });
    console.log("PASS 2: Shared dynamic form preview (mobile 390px) hides Email and renders custom question");

    // 3. Render Candidate Profile with Application Answers Panel (no email provided + optional unanswered)
    await p.evaluate(() => window.renderView("answers"));
    await p.getByText("Application answers").waitFor();
    await p.getByText("Let's discuss").waitFor();
    await p.getByText("Unanswered (optional question)").waitFor();
    await p.getByText("No email provided").waitFor();
    await p.screenshot({ path: path.join(OUT, "applicant-answers-1440.png"), fullPage: true });
    console.log("PASS 3: Candidate Profile Application answers panel verified (custom answer, unanswered optional, disabled email)");

    // 4. Live Public /careers/[id] mobile 390px check
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mp = await mobCtx.newPage();
    await mp.goto(BASE + "/careers/f7d1bddd-5979-4c78-8681-f32e87966f98", { waitUntil: "load" });
    const mobOverflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(mobOverflow, false, "Mobile /careers/[id] must have zero horizontal overflow");
    await mp.screenshot({ path: path.join(OUT, "public-career-form-390.png"), fullPage: true });
    console.log("PASS 4: Public /careers/[id] mobile 390px verified with zero overflow");
    await mobCtx.close();

    await ctx.close();
  } finally {
    await browser.close();
  }
  console.log("\nALL 4 V5.1 BUILDER & ANSWERS BROWSER CHECKS PASSED.");
}

run().catch((err) => {
  console.error("V5.1 BROWSER TEST FAILED:", err);
  process.exit(1);
});
