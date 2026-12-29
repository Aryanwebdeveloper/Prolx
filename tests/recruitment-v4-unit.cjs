const assert = require("node:assert/strict");
const fs = require("fs");
const ts = require("typescript");

// Transpile and load src/lib/prolx-os/recruitment.ts directly
const src = fs.readFileSync("src/lib/prolx-os/recruitment.ts", "utf8");
const out = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

const mod = { exports: {} };
const fn = new Function("require", "module", "exports", out);
fn(
  (id) => {
    if (id === "./workspaces") {
      return {
        workspacePath: (g, s) =>
          `/dashboard/workspaces/${g.workspace}?org=${g.organization_id}${s ? `&section=${s}` : ""}`,
      };
    }
    return require(id);
  },
  mod,
  mod.exports
);
const rec = mod.exports;

// 1. Pakistani mobile normalization 03XXXXXXXXX -> +923XXXXXXXXX
assert.deepEqual(rec.normalizeWhatsAppPhone("03001234567", "+92"), {
  e164: "+923001234567",
  digits: "923001234567",
  valid: true,
});
assert.deepEqual(rec.normalizeWhatsAppPhone("0330-0356046", "+92"), {
  e164: "+923300356046",
  digits: "923300356046",
  valid: true,
});
// International number with country selection
assert.deepEqual(rec.normalizeWhatsAppPhone("07700900123", "+44"), {
  e164: "+447700900123",
  digits: "447700900123",
  valid: true,
});
// Invalid number rejected
assert.equal(rec.normalizeWhatsAppPhone("abc123", "+92").valid, false);

// 2. WhatsApp URL generation
const waUrl = rec.buildWhatsAppUrl(
  "03001234567",
  rec.defaultWhatsAppMessage({
    candidateName: "Ayesha Khan",
    roleTitle: "Sales & Marketing",
    senderName: "Aryan Waheed",
  })
);
assert.ok(waUrl.startsWith("https://wa.me/923001234567?text="));
assert.ok(decodeURIComponent(waUrl).includes("Hi Ayesha, this is Aryan from Prolx about your Sales & Marketing application."));

// 3. URL scheme safety
assert.equal(rec.validateSafeHttpUrl("https://linkedin.com/in/test").valid, true);
assert.equal(rec.validateSafeHttpUrl("javascript:alert(1)").valid, false);
assert.equal(rec.validateSafeHttpUrl("data:text/html,hi").valid, false);

// 4. PDF magic bytes
assert.equal(rec.isPdfMagicBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])), true);
assert.equal(rec.isPdfMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d])), false);

// 5. Stage normalization & Sales & Marketing criteria
assert.equal(rec.normalizeStage("applied"), "new");
assert.equal(rec.normalizeStage("screening"), "reviewing");
const smCriteria = rec.defaultCriteriaForRole("Sales & Marketing", "Marketing");
assert.equal(smCriteria.length, 5);
assert.equal(smCriteria[0].key, "communication");

// 6. Deep link builder preserves org, section, tab, job, stage
const deep = rec.buildRecruitmentPath(
  { organization_id: "org-1", organization_name: "Prolx", workspace: "executive", department_id: null },
  { tab: "applications", job: "job-1", stage: "shortlisted" }
);
assert.equal(
  deep,
  "/dashboard/workspaces/executive?org=org-1&section=recruitment&tab=applications&job=job-1&stage=shortlisted"
);

console.log("ALL V4 RECRUITMENT UNIT TESTS PASSED");
