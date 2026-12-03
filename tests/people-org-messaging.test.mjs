import test from "node:test";
import assert from "node:assert/strict";

const legacyRoleLabels = {
  admin: "CEO / Super Admin",
  hr_manager: "Human Resources",
  project_manager: "Corporate Management",
  team_lead: "Department Head",
  staff: "Employee / Staff",
  client: "Client",
  executive: "CEO / Super Admin",
  hr: "Human Resources",
  management: "Corporate Management",
  team: "Department Head / Team Lead",
  sales: "Sales & CRM",
  finance: "Finance & Accounts",
};

function formatRoleLabel(role) {
  if (!role) return "Employee / Staff";
  const key = role.trim().toLowerCase();
  return legacyRoleLabels[key] ?? role.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function normalizePrimaryDepartment(raw) {
  const val = (raw || "").trim().toLowerCase();
  if (!val) return "Software Development";
  if (val === "leadership") return "Leadership";
  if (["engineering", "wordpress", "software development", "development", "mobile development", "full stack", "qa"].some((k) => val.includes(k))) {
    return "Software Development";
  }
  if (["design", "graphic", "ui/ux", "branding", "creative", "video", "motion"].some((k) => val.includes(k))) {
    return "Design & Creative";
  }
  if (["marketing", "sales", "seo", "social", "growth", "business"].some((k) => val.includes(k))) {
    return "Digital Marketing & Sales";
  }
  if (["hr", "human resources", "operations", "admin", "recruitment"].some((k) => val.includes(k))) {
    return "HR & Corporate Operations";
  }
  return raw.trim();
}

function deduplicateWorkspaces(role, status, grantedWorkspaces) {
  if (status !== "active") return [];
  const base =
    role === "admin"
      ? ["executive", "hr", "management", "staff", "sales", "finance"]
      : role === "client"
        ? ["client"]
        : ["staff"];
  return Array.from(new Set([...base, ...grantedWorkspaces]));
}

function projectPublicMember(row) {
  if (!row || row.is_active === false || row.is_visible === false) return null;
  if (row.publication_status && row.publication_status !== "published") return null;
  return {
    id: row.id,
    full_name: row.full_name,
    role: row.show_designation === false ? "" : row.role,
    department: row.department,
    photo_url: row.show_photo === false ? null : row.photo_url,
    bio: row.show_bio === false ? null : row.bio,
    linkedin_url: row.linkedin_url,
    github_url: row.github_url,
    is_leadership: Boolean(row.is_leadership),
    feature_on_homepage: row.feature_on_homepage ?? true,
  };
}

test("formatRoleLabel converts raw database role identifiers to friendly titles", () => {
  assert.equal(formatRoleLabel("hr_manager"), "Human Resources");
  assert.equal(formatRoleLabel("project_manager"), "Corporate Management");
  assert.equal(formatRoleLabel("team_lead"), "Department Head");
  assert.equal(formatRoleLabel("staff"), "Employee / Staff");
  assert.equal(formatRoleLabel("admin"), "CEO / Super Admin");
});

test("deduplicateWorkspaces eliminates duplicate Employee / Staff badges and blocks inactive accounts", () => {
  assert.deepEqual(deduplicateWorkspaces("staff", "active", ["staff", "hr"]), ["staff", "hr"]);
  assert.deepEqual(deduplicateWorkspaces("staff", "pending", ["hr"]), []);
  assert.deepEqual(deduplicateWorkspaces("staff", "suspended", ["hr", "management"]), []);
  assert.deepEqual(deduplicateWorkspaces("staff", "archived", ["hr"]), []);
});

test("normalizePrimaryDepartment maps legacy specialties into the four primary departments", () => {
  assert.equal(normalizePrimaryDepartment("Engineering"), "Software Development");
  assert.equal(normalizePrimaryDepartment("WordPress"), "Software Development");
  assert.equal(normalizePrimaryDepartment("Graphic Design"), "Design & Creative");
  assert.equal(normalizePrimaryDepartment("Marketing"), "Digital Marketing & Sales");
  assert.equal(normalizePrimaryDepartment("Human Resources"), "HR & Corporate Operations");
  assert.equal(normalizePrimaryDepartment("Leadership"), "Leadership");
});

test("projectPublicMember enforces publication allowlist and photo/profile visibility", () => {
  const hidden = projectPublicMember({
    id: "1",
    full_name: "Test User",
    role: "Engineer",
    is_active: true,
    is_visible: true,
    publication_status: "hidden",
    linked_user_id: "secret-uuid",
  });
  assert.equal(hidden, null);

  const publishedNoPhoto = projectPublicMember({
    id: "2",
    full_name: "Published User",
    role: "Designer",
    photo_url: "https://example.com/photo.webp",
    show_photo: false,
    is_active: true,
    is_visible: true,
    publication_status: "published",
    linked_user_id: "secret-uuid",
    email: "private@prolx.test",
  });
  assert.ok(publishedNoPhoto);
  assert.equal(publishedNoPhoto.photo_url, null);
  assert.equal("linked_user_id" in publishedNoPhoto, false);
  assert.equal("email" in publishedNoPhoto, false);
});

