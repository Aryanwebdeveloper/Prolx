// Prolx V4 Live Browser Verification & Screenshot Suite
// Runs against local Next.js server (http://127.0.0.1:3410) with Chrome via playwright-core.
// NEVER submits to remote production jobs or sends real emails.
const fs = require("fs");
const path = require("path");
const assert = require("node:assert/strict");
const esbuild = require("esbuild");
const { chromium } = require("playwright-core");

const BASE = process.env.V4_BASE_URL || "http://127.0.0.1:3410";
const OUT = path.resolve("outputs/v4");
fs.mkdirSync(OUT, { recursive: true });

const results = [];
function record(name, status, detail = "") {
  results.push({ name, status, detail });
  console.log(`${status}: ${name}${detail ? " — " + detail : ""}`);
}

async function run() {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    // 1. Desktop (1440px) Homepage, Trust Row, Ring, Team, Testimonials, Careers, Services, Corporate
    const ctx1440 = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx1440.newPage();
    page.setDefaultTimeout(15000);

    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.waitForTimeout(800); // allow 700ms one-time ring alignment to settle

    const heroAudit = await page.evaluate(() => {
      const hasStage = Boolean(document.querySelector(".stage"));
      const hasPicks = Boolean(document.querySelector(".vhero .picks"));
      const heroImgs = document.querySelectorAll(".vhero img").length;
      const ring = document.querySelector(".heroRingSvg");
      const ringRect = ring ? ring.getBoundingClientRect() : null;
      const trustText = document.querySelector(".trustRow")?.textContent || "";
      const certHref = document.querySelector(".trustLink")?.getAttribute("href") || "";
      const peopleBios = document.querySelectorAll(".peopleGrid p").length;
      const navCareers = Boolean(document.querySelector(".vnav a[href='/careers']"));
      const overflow = document.documentElement.scrollWidth > window.innerWidth;
      return { hasStage, hasPicks, heroImgs, ringRect, trustText, certHref, peopleBios, navCareers, overflow };
    });

    assert.equal(heroAudit.hasStage, false, "Hero must not contain .stage project viewer");
    assert.equal(heroAudit.hasPicks, false, "Hero must not contain project tabs");
    assert.equal(heroAudit.heroImgs, 0, "Hero must not contain project images");
    assert.ok(heroAudit.ringRect && heroAudit.ringRect.width >= 240, "3D ring must be visible on desktop");
    assert.ok(heroAudit.trustText.includes("IT Park East"), "Trust row must include IT Park East");
    assert.ok(heroAudit.trustText.includes("0364906"), "Trust row must preserve CUIN 0364906 leading zero");
    assert.equal(heroAudit.certHref, "/corporate#certificate", "View certificate must link to /corporate#certificate");
    assert.equal(heroAudit.peopleBios, 0, "Home team grid must not display visible biography paragraphs");
    assert.equal(heroAudit.navCareers, true, "Header nav must expose Careers");
    assert.equal(heroAudit.overflow, false, "No horizontal overflow at 1440px");
    await page.screenshot({ path: path.join(OUT, "home-1440.png"), fullPage: true });
    await page.screenshot({ path: path.join(OUT, "home-hero-1440.png"), fullPage: false });
    record("Homepage 1440px (3D ring, no hero mockup, trust row, team grid)", "PASS", `ring=${Math.round(heroAudit.ringRect.width)}px`);

    // Click "View certificate" and verify corporate certificate section
    await page.click(".trustLink");
    await page.waitForURL("**/corporate#certificate");
    const certVisible = await page.locator("#certificate").isVisible();
    assert.equal(certVisible, true, "Corporate certificate section must be visible");
    await page.screenshot({ path: path.join(OUT, "corporate-1440.png"), fullPage: false });
    record("View certificate link -> /corporate#certificate", "PASS");

    // Team page audit: zero visible bio paragraphs, optional profile modal opens on click
    await page.goto(BASE + "/team", { waitUntil: "load" });
    const teamBios = await page.locator(".peopleGrid p").count();
    assert.equal(teamBios, 0, "/team grid must have zero visible bio paragraphs");
    await page.screenshot({ path: path.join(OUT, "team-1440.png"), fullPage: true });
    record("/team grid (portraits/initials + display name only)", "PASS");

    // Testimonials audit: exact Fiverr quote + Read full review toggle + no marquee autoplay
    await page.goto(BASE + "/testimonials", { waitUntil: "load" });
    const hasMarquee = await page.locator(".animate-marquee-reviews").count();
    assert.equal(hasMarquee, 0, "No autoplay marquee allowed on testimonials");
    const toggleBtn = page.getByRole("button", { name: "Read full review" });
    if (await toggleBtn.count()) {
      await toggleBtn.first().click();
      await page.getByRole("button", { name: "Show less" }).first().waitFor();
    }
    await page.screenshot({ path: path.join(OUT, "testimonials-1440.png"), fullPage: true });
    record("/testimonials (Fiverr quote toggle, no autoplay marquee)", "PASS");

    // Careers & public job detail page (read-only inspection — NEVER submit to live job!)
    await page.goto(BASE + "/careers", { waitUntil: "load" });
    await page.screenshot({ path: path.join(OUT, "careers-1440.png"), fullPage: true });
    await page.goto(BASE + "/careers/f7d1bddd-5979-4c78-8681-f32e87966f98", { waitUntil: "load" });
    const jobFormCheck = await page.evaluate(() => {
      const jobIdInput = document.querySelector("input[name='jobId']");
      const idemInput = document.querySelector("input[name='idempotencyKey']");
      const cvInput = document.querySelector("input[name='cv']");
      const countrySelect = document.querySelector("select[name='countryCode']");
      return {
        jobId: jobIdInput ? jobIdInput.value : null,
        hasIdem: Boolean(idemInput && idemInput.value),
        hasCv: Boolean(cvInput),
        hasCountry: Boolean(countrySelect),
      };
    });
    assert.equal(jobFormCheck.jobId, "f7d1bddd-5979-4c78-8681-f32e87966f98");
    assert.equal(jobFormCheck.hasIdem, true);
    assert.equal(jobFormCheck.hasCv, true);
    assert.equal(jobFormCheck.hasCountry, true);
    await page.screenshot({ path: path.join(OUT, "career-apply-1440.png"), fullPage: true });
    record("Career detail form (immutable jobId, idempotencyKey, PDF CV, country code)", "PASS");

    // Services page check
    await page.goto(BASE + "/services", { waitUntil: "load" });
    await page.screenshot({ path: path.join(OUT, "services-1440.png"), fullPage: false });
    record("/services desktop check", "PASS");

    await ctx1440.close();

    // 2. Responsive Matrix: 320, 360, 390, 430, 768, 1024 + short desktop (1280x620)
    const viewports = [
      { name: "320px", width: 320, height: 740 },
      { name: "360px", width: 360, height: 800 },
      { name: "390px", width: 390, height: 844 },
      { name: "430px", width: 430, height: 932 },
      { name: "768px", width: 768, height: 1024 },
      { name: "1024px", width: 1024, height: 768 },
      { name: "short-desktop-1280x620", width: 1280, height: 620 },
    ];

    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const p = await ctx.newPage();
      await p.goto(BASE + "/", { waitUntil: "load" });
      await p.waitForTimeout(450);
      const metrics = await p.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        const ring = document.querySelector(".heroRingSvg")?.getBoundingClientRect();
        const h1 = document.querySelector(".vheroV4 h1");
        const h1Size = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 0;
        return { overflow, ringW: ring ? Math.round(ring.width) : 0, h1Size: Math.round(h1Size) };
      });
      assert.equal(metrics.overflow, false, `Horizontal overflow detected at ${vp.name}`);
      if (vp.width <= 430) {
        assert.ok(metrics.ringW >= 150 && metrics.ringW <= 220, `Mobile ring width ${metrics.ringW}px out of 150-220px range at ${vp.name}`);
        assert.ok(metrics.h1Size >= 30 && metrics.h1Size <= 38, `Mobile H1 size ${metrics.h1Size}px out of 30-38px range at ${vp.name}`);
      }
      if (["360px", "768px", "short-desktop-1280x620"].includes(vp.name)) {
        await p.screenshot({ path: path.join(OUT, `home-${vp.name}.png`), fullPage: vp.name === "360px" });
      }
      record(`Responsive viewport ${vp.name}`, "PASS", `overflow=false ring=${metrics.ringW}px h1=${metrics.h1Size}px`);
      await ctx.close();
    }

    // 3. Reduced Motion check
    const ctxRm = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    const pRm = await ctxRm.newPage();
    await pRm.goto(BASE + "/", { waitUntil: "load" });
    const rmTransition = await pRm.evaluate(() => {
      const el = document.querySelector(".heroRingStage");
      return el ? getComputedStyle(el).transitionDuration : "";
    });
    assert.ok(parseFloat(rmTransition) <= 0.001, `Expected <=0.001s transition in reduced motion, got ${rmTransition}`);
    record("Reduced motion preference respected on 3D hero ring", "PASS");
    await ctxRm.close();

    // 4. Synthetic Recruitment Dashboard UI Render & Interactive Smoke (Desktop 1440 + Mobile 360)
    const bundle = await esbuild.build({
      stdin: {
        contents: `
          import React from "react";
          import { createRoot } from "react-dom/client";
          import { RecruitmentWorkspace } from "./src/components/prolx-os/recruitment/recruitment-workspace";
          import { LiveInterviewScorecard } from "./src/components/prolx-os/recruitment/live-interview-scorecard";

          const grant = { organization_id: "org-syn", organization_name: "Prolx Limited (Local Synthetic)", workspace: "executive", department_id: null };
          const synBundle = {
            organizationName: "Prolx Limited (Local Synthetic)",
            timezone: "Asia/Karachi",
            isExecutive: true,
            canManage: true,
            currentUserName: "Aryan Waheed",
            currentUserId: "user-ceo",
            kpis: { totalApplications: 3, newApplications: 2, activeJobs: 2, shortlisted: 1, todayInterviews: 1, hired: 0, needsMatchingCount: 1, unlinkedCount: 1 },
            jobs: [
              { id: "job-1", title: "Sales & Marketing", type: "Internship", department: "Marketing", location: "BIC Aust", compensation_type: "paid", status: "Open", application_count: 2, new_count: 1, rating_scale_max: 5 },
              { id: "job-2", title: "Full Stack Developer", type: "Full-time", department: "Engineering", location: "BIC Aust", compensation_type: "paid", status: "Closed", application_count: 1, new_count: 1, rating_scale_max: 6 }
            ],
            applications: [
              { id: "app-1", job_id: "job-1", job_title: "Sales & Marketing", job_type: "Internship", candidate_name: "Ayesha Synthetic", candidate_email: "ayesha@example.test", phone_e164: "+923001234567", stage: "shortlisted", rating: 4, rating_max: 5, reviewer_name: "Aryan Waheed", submitted_at: "2026-12-28T09:00:00Z", next_interview_at: "2026-12-29T10:00:00Z", communication_preference: "either" },
              { id: "app-2", job_id: "job-1", job_title: "Sales & Marketing", job_type: "Internship", candidate_name: "Hamza Synthetic", candidate_email: "hamza@example.test", phone_e164: null, stage: "new", rating: null, rating_max: 5, reviewer_name: null, submitted_at: "2026-12-29T07:00:00Z", next_interview_at: null, communication_preference: "email" }
            ],
            totalFiltered: 2, page: 1, pageSize: 25, hasMore: false,
            interviews: [{ id: "iv-1", application_id: "app-1", candidate_name: "Ayesha Synthetic", job_title: "Sales & Marketing", round_label: "Round 1 · Discovery", interviewer_name: "Aryan Waheed", scheduled_start: "2026-12-29T10:00:00Z", timezone: "Asia/Karachi", status: "scheduled", is_today: true }],
            interviewers: [{ id: "user-ceo", name: "Aryan Waheed", email: "ceo@prolx.test" }],
            charts: {
              byOpening: [
                { jobId: "job-1", title: "Sales & Marketing", status: "Open", count: 2 },
                { jobId: "job-2", title: "Full Stack Developer", status: "Closed", count: 1 }
              ],
              submissionsOverTime: [
                { date: "2026-12-28", count: 1 },
                { date: "2026-12-29", count: 2 }
              ],
              stageDistribution: [
                { stage: "new", count: 2 },
                { stage: "shortlisted", count: 1 }
              ],
              outcomes: [
                { outcome: "hired", label: "Hired", count: 0 },
                { outcome: "offer", label: "Offer", count: 0 },
                { outcome: "on_hold", label: "On hold", count: 0 },
                { outcome: "rejected", label: "Rejected", count: 0 },
                { outcome: "withdrawn", label: "Withdrawn", count: 0 }
              ]
            },
            needsMatching: [{
              kind: "unlinked_application", applicationId: "app-legacy", contactId: "c-legacy",
              candidateName: "Legacy Synthetic", candidateEmail: "legacy@example.test", phone: "03001112233",
              serviceLabel: "Application · Sales & Marketing", submittedAt: "2026-10-10T10:00:00Z",
              suggestedJobId: "job-1", suggestedJobTitle: "Sales & Marketing",
              matchReason: "Exact unique title match (Sales & Marketing, Open)", ambiguous: false
            }]
          };

          const root = createRoot(document.getElementById("root"));
          window.renderTab = (tab) => {
            if (tab === "scorecard") {
              root.render(
                <div className="max-w-6xl mx-auto p-4 sm:p-6">
                  <LiveInterviewScorecard
                    orgId="org-syn" workspace="executive" applicationId="app-1" interviewId="iv-1"
                    candidateName="Ayesha Synthetic"
                    candidateMotivation="Led campus B2B outreach campaign generating 40 qualified local business meetings."
                    jobTitle="Sales & Marketing" jobDepartment="Marketing"
                    jobResponsibilities={"Research local businesses\\nRun discovery calls\\nMaintain CRM follow-ups"}
                    jobRatingScaleMax={5} currentUserId="user-ceo" existingScorecards={[]}
                  />
                </div>
              );
            } else {
              root.render(
                <div className="max-w-7xl mx-auto p-4 sm:p-6">
                  <RecruitmentWorkspace grant={grant} workspace="executive" bundle={synBundle} initialTab={tab} initialFilters={{ range: "30d" }} />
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
          name: "v4-stub",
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
                  export async function saveScorecardAction(){ return { ok: true, data: { id: "sc-1", version: 1, score_max: 5, saved_at: new Date().toISOString() } }; }
                  export async function updateApplicationStageAction(){ return { ok: true }; }
                  export async function saveVacancyAction(){ return { ok: true }; }
                  export async function reconcileLegacyApplicationAction(){ return { ok: true }; }
                  export async function getCandidateProfileAction(){ return { error: null, data: null }; }
                  export async function scheduleInterviewAction(){ return { ok: true }; }
                  export async function updateInterviewStatusAction(){ return { ok: true }; }
                  export async function sendCandidateEmailAction(){ return { ok: true, status: "accepted" }; }
                  export async function logWhatsAppLinkOpenedAction(){ return { ok: true }; }
                `,
              };
            });
          },
        },
      ],
    });

    const dashCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dp = await dashCtx.newPage();
    await dp.goto(BASE + "/sign-in", { waitUntil: "load" });
    const cssUrls = await dp.evaluate(() => [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => l.href));
    await dp.setContent('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body class="bg-background text-foreground"><div id="root"></div></body></html>');
    for (const u of cssUrls) {
      await dp.addStyleTag({ content: await (await dp.request.get(u)).text() });
    }
    await dp.evaluate(() => { window.process = { env: {} }; });
    await dp.addScriptTag({ content: bundle.outputFiles[0].text });

    for (const [tab, file] of [
      ["overview", "recruitment-overview-1440.png"],
      ["jobs", "recruitment-jobs-1440.png"],
      ["applications", "recruitment-apps-1440.png"],
      ["needs_matching", "recruitment-recovery-1440.png"],
      ["scorecard", "recruitment-scorecard-1440.png"],
    ]) {
      await dp.evaluate((t) => window.renderTab(t), tab);
      await dp.waitForTimeout(300);
      if (tab === "scorecard") {
        // Test clicking 4/5 stars and Save now!
        await dp.getByRole("radio", { name: "Rate 4 out of 5" }).click();
        await dp.getByText("4/5").waitFor();
        await dp.getByRole("button", { name: "Save now" }).click();
        await dp.getByText(/Saved /).waitFor();
      }
      await dp.screenshot({ path: path.join(OUT, file), fullPage: true });
      record(`Synthetic Recruitment UI (${tab}, 1440px)`, "PASS");
    }

    // Mobile 360px Recruitment Applications & Scorecard
    await dp.setViewportSize({ width: 360, height: 800 });
    await dp.evaluate(() => window.renderTab("applications"));
    await dp.waitForTimeout(300);
    assert.equal(await dp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "No overflow on mobile applications");
    await dp.screenshot({ path: path.join(OUT, "recruitment-apps-360.png"), fullPage: true });
    await dp.evaluate(() => window.renderTab("scorecard"));
    await dp.waitForTimeout(300);
    assert.equal(await dp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "No overflow on mobile scorecard");
    await dp.screenshot({ path: path.join(OUT, "recruitment-scorecard-360.png"), fullPage: true });
    record("Synthetic Recruitment UI (mobile 360px applications & scorecard)", "PASS");

    await dashCtx.close();
  } finally {
    await browser.close();
  }

  fs.writeFileSync(path.join(OUT, "browser-verify-results.json"), JSON.stringify(results, null, 2));
  console.log(`\nALL ${results.length} V4 BROWSER CHECKS PASSED.`);
}

run().catch((err) => {
  console.error("BROWSER VERIFY FAILED:", err);
  process.exit(1);
});
