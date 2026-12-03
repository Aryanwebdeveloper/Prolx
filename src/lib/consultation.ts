export const meetingTypes = [
  {
    id: "discovery",
    label: "Free Discovery Call",
    duration: "30 minutes",
    costLabel: "FREE",
    about: "Discuss your business goals, key challenges, and possible technology directions.",
  },
  {
    id: "discussion",
    label: "Project Discussion",
    duration: "45 minutes",
    costLabel: "FREE",
    about: "Walk through workflows, feature scope, timelines, and commercial estimation.",
  },
  {
    id: "review",
    label: "Technical Consultation",
    duration: "60 minutes",
    costLabel: "FREE (Introductory)",
    about: "Review architecture, integrations, SaaS design, or modernization questions.",
  },
  {
    id: "client-sync",
    label: "Existing Client Meeting",
    duration: "30 minutes",
    costLabel: "Client Sync",
    about: "Review active project milestones, feedback, or portal/billing coordination.",
  },
];

export const slots = [
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
];

export const COMMON_TIMEZONES = [
  { value: "Asia/Karachi", label: "Pakistan Standard Time (PKT, UTC+5)" },
  { value: "Asia/Dubai", label: "Gulf Standard Time (GST, UTC+4)" },
  { value: "Asia/Riyadh", label: "Arabia Standard Time (AST, UTC+3)" },
  { value: "Europe/London", label: "London (GMT/BST)" },
  { value: "Europe/Berlin", label: "Central European Time (CET/CEST)" },
  { value: "America/New_York", label: "US Eastern Time (ET)" },
  { value: "America/Los_Angeles", label: "US Pacific Time (PT)" },
  { value: "UTC", label: "Coordinated Universal Time (UTC)" },
];

export function consultationDates(now = new Date()) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const start = Date.parse(day + "T12:00:00Z");
  const dates: string[] = [];
  for (let i = 1; i <= 21; i++) {
    const d = new Date(start + i * 86400000);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) {
      dates.push(d.toISOString().slice(0, 10));
    }
  }
  return dates;
}

export function dateLabel(iso: string) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(iso + "T12:00:00Z"));
}
