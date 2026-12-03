export interface SolutionDefinition {
  id: string;
  slug: string;
  name: string;
  group: "Software & Technology" | "Creative & Digital";
  category: string;
  shortDesc: string;
  description: string;
  iconName: string;
  highlights: string[];
  benefits: string[];
  techStack: string[];
  deliverables: string[];
  bentoKey?:
    | "custom-software"
    | "saas"
    | "web-mobile"
    | "automation-ai"
    | "ui-ux"
    | "ecommerce-pos"
    | "seo-marketing"
    | "cloud-maintenance";
  featuredOrder: number;
}

export const SOLUTIONS_CATALOG: SolutionDefinition[] = [
  {
    id: "custom-business-software",
    slug: "custom-business-software",
    name: "Custom Business Software",
    group: "Software & Technology",
    category: "Software & Systems",
    shortDesc: "Tailored ERP, CRM, inventory, HRMS & reporting platforms built around your operations.",
    description:
      "Replace fragmented spreadsheets and manual bottlenecks with unified internal software engineered around your exact workflows, permissions, and reporting needs.",
    iconName: "Layers",
    highlights: ["ERP", "CRM", "POS", "Inventory", "HRMS", "Dashboards"],
    benefits: [
      "Centralizes orders, inventory, staff operations, and client records in one platform",
      "Role-based access controls for admins, managers, staff, and external clients",
      "Automated PDF/DOCX invoices, letters, and operational reports",
      "Scalable PostgreSQL & cloud architecture ready to evolve with your team",
    ],
    techStack: ["Next.js", "TypeScript", "PostgreSQL", "Supabase", "Node.js", "Tailwind CSS"],
    deliverables: [
      "Workflow discovery & architecture specification",
      "Role-based portal and database schema",
      "Custom dashboards, reporting, and document export",
      "Deployment, training, and handover documentation",
    ],
    bentoKey: "custom-software",
    featuredOrder: 1,
  },
  {
    id: "saas-development",
    slug: "saas-development",
    name: "SaaS Development",
    group: "Software & Technology",
    category: "SaaS & Platforms",
    shortDesc: "Multi-tenant subscription products, APIs, workspaces, and billing architecture.",
    description:
      "Turn product concepts into reliable multi-tenant SaaS platforms with secure authentication, team workspaces, usage analytics, and clean subscription-ready infrastructure.",
    iconName: "CloudCog",
    highlights: ["Multi-tenancy", "Auth", "Dashboards", "APIs", "Billing"],
    benefits: [
      "Structured multi-tenant data isolation and team permission models",
      "Authentication, onboarding flows, and workspace administration",
      "Real-time operational and link/usage analytics dashboards",
      "API-first design ready for third-party webhooks and billing integrations",
    ],
    techStack: ["Next.js", "React", "TypeScript", "PostgreSQL", "Supabase", "REST APIs"],
    deliverables: [
      "Product MVP scoping & system architecture",
      "Multi-tenant application & admin console",
      "Analytics, API endpoints, and security hardening",
      "Production rollout & monitoring setup",
    ],
    bentoKey: "saas",
    featuredOrder: 2,
  },
  {
    id: "web-applications",
    slug: "web-applications",
    name: "Web Applications",
    group: "Software & Technology",
    category: "Software & Systems",
    shortDesc: "Fast, resilient browser applications for customers, operations, and portals.",
    description:
      "Modern full-stack web applications engineered for speed, accessibility, and maintainability across desktop and mobile browsers.",
    iconName: "Code2",
    highlights: ["Next.js", "TypeScript", "Server Actions", "Portals"],
    benefits: [
      "Fast initial load times with server-rendered React & Next.js App Router",
      "Responsive layouts tested across mobile, tablet, and desktop viewports",
      "Clean component architecture that remains easy to extend over time",
      "WCAG-conscious accessibility and semantic markup",
    ],
    techStack: ["Next.js", "React", "TypeScript", "Tailwind CSS", "PostgreSQL"],
    deliverables: [
      "Interactive frontend & responsive component library",
      "Backend APIs, database persistence, and validation",
      "Cross-browser QA & Core Web Vitals optimization",
    ],
    bentoKey: "web-mobile",
    featuredOrder: 3,
  },
  {
    id: "mobile-applications",
    slug: "mobile-applications",
    name: "Mobile Applications",
    group: "Software & Technology",
    category: "Mobile & Cross-Platform",
    shortDesc: "Cross-platform Android and iOS experiences backed by unified cloud APIs.",
    description:
      "Intuitive mobile applications for customer engagement, booking, commerce, and field operations—connected seamlessly to your web backend.",
    iconName: "Smartphone",
    highlights: ["iOS & Android", "PWA", "Capacitor", "React Native"],
    benefits: [
      "Shared business logic and unified cloud APIs across web and mobile",
      "Touch-optimized navigation, offline-resilient flows, and fast responsiveness",
      "Consistent visual identity across mobile and desktop interfaces",
    ],
    techStack: ["React Native", "Capacitor", "TypeScript", "Supabase", "PWA"],
    deliverables: [
      "Mobile UX flows & interactive screen prototypes",
      "Cross-platform iOS & Android build pipeline",
      "API synchronization & release preparation",
    ],
    featuredOrder: 9,
  },
  {
    id: "desktop-applications",
    slug: "desktop-applications",
    name: "Desktop Applications",
    group: "Software & Technology",
    category: "Software & Systems",
    shortDesc: "Dedicated desktop software for retail counters, offices, and operational teams.",
    description:
      "Focused desktop utilities and point-of-operations applications designed for keyboard efficiency, reliable local-to-cloud sync, and daily business continuity.",
    iconName: "Monitor",
    highlights: ["Cross-platform", "Keyboard-first", "Local Sync", "POS Ready"],
    benefits: [
      "Fast keyboard-driven workflows built for front-desk and back-office operators",
      "Direct printing, PDF/DOCX export, and receipt/report workflows",
      "Cloud synchronization when connectivity is available",
    ],
    techStack: ["TypeScript", "React", "Node.js", "PostgreSQL"],
    deliverables: [
      "Desktop interface & workflow optimization",
      "Data persistence & cloud sync layer",
      "Packaging & deployment documentation",
    ],
    featuredOrder: 10,
  },
  {
    id: "erp-and-crm-systems",
    slug: "erp-and-crm-systems",
    name: "ERP and CRM Systems",
    group: "Software & Technology",
    category: "Software & Systems",
    shortDesc: "Unified customer pipelines, inventory, invoicing, attendance, and approvals.",
    description:
      "Connected ERP and CRM platforms tailored to distribution, retail, service teams, and growing enterprises—combining customer tracking with internal operations.",
    iconName: "Database",
    highlights: ["Lead Pipelines", "Invoicing", "Inventory", "Attendance"],
    benefits: [
      "Eliminates duplicate data entry between sales, warehouse, and finance teams",
      "Tracks leads, quotations, invoices, and client documents in one audit trail",
      "Real-time visibility across branches, field teams, and managers",
    ],
    techStack: ["Next.js", "PostgreSQL", "Supabase", "TypeScript", "jsPDF"],
    deliverables: [
      "Data model for clients, stock, orders, and staff workflows",
      "Admin, staff, and client self-service portals",
      "Automated invoice and company letter generation",
    ],
    featuredOrder: 11,
  },
  {
    id: "point-of-sale-systems",
    slug: "point-of-sale-systems",
    name: "Point of Sale Systems",
    group: "Software & Technology",
    category: "Commerce & Retail",
    shortDesc: "Fast billing, stock updates, multi-counter tracking, and sales reporting.",
    description:
      "Reliable point-of-sale workflows connecting retail counters with real-time inventory, customer orders, and daily financial reconciliation.",
    iconName: "CreditCard",
    highlights: ["Fast Checkout", "SKU Sync", "Receipts", "Daily Reports"],
    benefits: [
      "Synchronizes counter sales directly with central inventory levels",
      "Reduces billing errors with barcode/SKU lookup and clear line-item totals",
      "Provides owners with clear daily sales and stock summaries",
    ],
    techStack: ["Next.js", "TypeScript", "PostgreSQL", "Supabase"],
    deliverables: [
      "POS billing interface & receipt generation",
      "Inventory & supplier stock linkage",
      "Role-based cashier and manager reporting",
    ],
    featuredOrder: 12,
  },
  {
    id: "ai-and-business-automation",
    slug: "ai-and-business-automation",
    name: "AI and Business Automation",
    group: "Software & Technology",
    category: "Automation & AI",
    shortDesc: "Connect systems, automate approvals, and reduce repetitive manual work.",
    description:
      "Practical workflow automation and AI-assisted business tooling that links forms, approvals, notifications, document generation, and operational reporting.",
    iconName: "Workflow",
    highlights: ["Workflow Nodes", "Document Gen", "AI Assistants", "Alerts"],
    benefits: [
      "Automates repetitive status updates, scheduling, and document creation",
      "Connects intake forms, CRM pipelines, and internal notifications cleanly",
      "Practical AI integrations grounded in your actual business data",
    ],
    techStack: ["Node.js", "TypeScript", "APIs", "Webhooks", "PostgreSQL"],
    deliverables: [
      "Process audit & automation blueprint",
      "Automated pipeline, cron, and webhook integrations",
      "Failure handling, audit logs, and team controls",
    ],
    bentoKey: "automation-ai",
    featuredOrder: 4,
  },
  {
    id: "api-integrations",
    slug: "api-integrations",
    name: "API Integrations",
    group: "Software & Technology",
    category: "Software & Systems",
    shortDesc: "Reliable bridges between payment gateways, CRMs, ERPs, and third-party tools.",
    description:
      "Clean, fault-tolerant API integrations that synchronize data across your accounting, logistics, authentication, communication, and storefront tools.",
    iconName: "Plug",
    highlights: ["REST & Webhooks", "OAuth", "Sync Pipelines", "Validation"],
    benefits: [
      "Eliminates manual CSV exports between disconnected platforms",
      "Server-side validation, idempotency, and clear error logging",
      "Secure credential handling and minimal-privilege scopes",
    ],
    techStack: ["Node.js", "TypeScript", "REST APIs", "Webhooks", "Supabase"],
    deliverables: [
      "Integration contract & payload mapping",
      "Authenticated API connector & retry logic",
      "Monitoring & error recovery documentation",
    ],
    featuredOrder: 13,
  },
  {
    id: "ui-ux-design",
    slug: "ui-ux-design",
    name: "UI/UX Design",
    group: "Creative & Digital",
    category: "Design & Brand",
    shortDesc: "Research-backed interfaces, wireframes, design systems, and clickable prototypes.",
    description:
      "User interfaces designed for clarity, speed of comprehension, and conversion—moving systematically from user flows and wireframes to production-ready design systems.",
    iconName: "PenTool",
    highlights: ["Wireframes", "Figma Systems", "Prototypes", "WCAG"],
    benefits: [
      "Reduces engineering rework by validating user journeys before development",
      "Reusable component tokens and typography scales for consistent growth",
      "Accessible contrast, clear hierarchy, and friction-free mobile layouts",
    ],
    techStack: ["Figma", "Design Systems", "Interactive Prototyping"],
    deliverables: [
      "Information architecture & user flow diagrams",
      "Low-fidelity wireframes & interactive Figma prototype",
      "Production UI kit, states, and developer handoff",
    ],
    bentoKey: "ui-ux",
    featuredOrder: 5,
  },
  {
    id: "product-design",
    slug: "product-design",
    name: "Product Design",
    group: "Creative & Digital",
    category: "Design & Brand",
    shortDesc: "End-to-end digital product strategy, onboarding, and complex dashboard UX.",
    description:
      "Holistic product design for SaaS and internal business systems, balancing business objectives with intuitive everyday workflows.",
    iconName: "Compass",
    highlights: ["Product Strategy", "Dashboard UX", "Onboarding", "Design QA"],
    benefits: [
      "Structures complex multi-role tools so teams adopt them quickly",
      "Aligns feature scope directly with user outcomes and business priorities",
    ],
    techStack: ["Figma", "Product Architecture", "UX Audits"],
    deliverables: [
      "Product structure & feature prioritization",
      "End-to-end interface screens & edge-case states",
      "Design review alongside engineering implementation",
    ],
    featuredOrder: 14,
  },
  {
    id: "website-development",
    slug: "website-development",
    name: "Website Development",
    group: "Creative & Digital",
    category: "Web & Commerce",
    shortDesc: "High-trust corporate sites and conversion-focused marketing platforms.",
    description:
      "Fast, SEO-structured, custom-engineered websites that establish immediate credibility, communicate complex value clearly, and convert visitors into inquiries.",
    iconName: "Globe",
    highlights: ["Corporate Sites", "Performance", "Technical SEO", "CMS"],
    benefits: [
      "Fast page loads, clean Core Web Vitals, and semantic HTML",
      "Structured metadata, Open Graph, sitemaps, and Schema.org markup",
      "CMS-managed pages so your team can publish updates easily",
    ],
    techStack: ["Next.js", "React", "TypeScript", "Tailwind CSS", "Supabase"],
    deliverables: [
      "Responsive corporate website & CMS integration",
      "Lead capture & consultation booking integration",
      "Technical SEO & analytics readiness",
    ],
    featuredOrder: 15,
  },
  {
    id: "ecommerce-development",
    slug: "ecommerce-development",
    name: "E-commerce Development",
    group: "Creative & Digital",
    category: "Commerce & Retail",
    shortDesc: "Product catalogs, cart & checkout flows, order tracking, and inventory sync.",
    description:
      "Complete digital storefronts and distribution portals designed to present products clearly, simplify checkout, and connect online orders to fulfillment.",
    iconName: "ShoppingBag",
    highlights: ["Catalogs", "Order Tracking", "Checkout", "Inventory Sync"],
    benefits: [
      "Organized product browsing, search, and variant selection",
      "Order management dashboards for fulfillment and customer updates",
      "Designed for both direct-to-consumer and B2B wholesale distribution",
    ],
    techStack: ["Next.js", "Shopify", "PostgreSQL", "Tailwind CSS"],
    deliverables: [
      "Storefront UI & mobile-first checkout experience",
      "Product, inventory, and order admin workflows",
      "SEO product structure & speed optimization",
    ],
    bentoKey: "ecommerce-pos",
    featuredOrder: 6,
  },
  {
    id: "wordpress-and-shopify",
    slug: "wordpress-and-shopify",
    name: "WordPress and Shopify",
    group: "Creative & Digital",
    category: "Web & Commerce",
    shortDesc: "Custom themes, storefront setups, speed cleanup, and dependable CMS workflows.",
    description:
      "Tailored WordPress corporate websites and Shopify online stores built cleanly without bloated plugins—ready for your team to manage content and orders.",
    iconName: "Store",
    highlights: ["Custom Themes", "Shopify Stores", "Elementor", "Speed Tuning"],
    benefits: [
      "Quick launch timeline with familiar editorial and store management tools",
      "Clean theme configuration focused on mobile usability and page speed",
    ],
    techStack: ["WordPress", "Shopify", "Liquid", "PHP", "CSS"],
    deliverables: [
      "Configured storefront or CMS site",
      "Essential SEO, contact, and store setup",
      "Editor handover walkthrough",
    ],
    featuredOrder: 16,
  },
  {
    id: "branding-and-graphic-design",
    slug: "branding-and-graphic-design",
    name: "Branding and Graphic Design",
    group: "Creative & Digital",
    category: "Design & Brand",
    shortDesc: "Visual identities, brand guidelines, pitch decks, and corporate collateral.",
    description:
      "Cohesive visual identity systems—logos, color systems, typography, stationery, social assets, and presentation decks—built for digital-first businesses.",
    iconName: "Palette",
    highlights: ["Brand Identity", "Logo Systems", "Collateral", "Guidelines"],
    benefits: [
      "Consistent visual language across website, software UI, and print assets",
      "Clean vector deliverables and reusable brand usage rules",
    ],
    techStack: ["Adobe Illustrator", "Figma", "Brand Systems"],
    deliverables: [
      "Primary & secondary logo marks",
      "Color, typography, and layout guidelines",
      "Social and corporate collateral templates",
    ],
    featuredOrder: 17,
  },
  {
    id: "seo-and-digital-marketing",
    slug: "seo-and-digital-marketing",
    name: "SEO and Digital Marketing",
    group: "Creative & Digital",
    category: "Growth & Visibility",
    shortDesc: "Technical SEO architecture, search visibility, and structured campaign foundations.",
    description:
      "Honest, sustainable search and digital presence foundations—improving site structure, metadata, content clarity, and conversion pathways without empty vanity metrics.",
    iconName: "TrendingUp",
    highlights: ["Technical SEO", "On-Page Structure", "Schema", "Content Strategy"],
    benefits: [
      "Clean heading hierarchy, canonical URLs, sitemaps, and structured data",
      "Clear landing pages aligned with real customer search intent",
      "Measurable conversion tracking setup without inflated guarantees",
    ],
    techStack: ["Technical SEO", "Schema.org", "Analytics", "Content Architecture"],
    deliverables: [
      "Technical SEO & crawlability audit",
      "Metadata, structured data, and internal linking plan",
      "Landing page & conversion funnel recommendations",
    ],
    bentoKey: "seo-marketing",
    featuredOrder: 7,
  },
  {
    id: "cloud-deployment-and-maintenance",
    slug: "cloud-deployment-and-maintenance",
    name: "Cloud, Deployment and Maintenance",
    group: "Software & Technology",
    category: "Infrastructure & Support",
    shortDesc: "Production hosting, security updates, backups, monitoring, and continuous improvements.",
    description:
      "Keep critical web applications and business systems fast, secure, and up to date with structured deployment pipelines, database backups, and ongoing engineering support.",
    iconName: "Server",
    highlights: ["Cloud Hosting", "Monitoring", "Security Patches", "Retainers"],
    benefits: [
      "Structured staging-to-production deployments and environment hygiene",
      "Ongoing dependency updates, bug fixes, and performance monitoring",
      "Dependable technical support for growing teams after launch",
    ],
    techStack: ["Vercel", "Supabase", "Docker", "Cloudinary", "CI/CD"],
    deliverables: [
      "Production environment & domain/SSL setup",
      "Monitoring, backup verification, and uptime checks",
      "Scheduled maintenance & iterative enhancements",
    ],
    bentoKey: "cloud-maintenance",
    featuredOrder: 8,
  },
];

export function mapCmsServiceToSolution(row: any): SolutionDefinition {
  const slug =
    row.slug ||
    String(row.name || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") ||
    String(row.id);

  const catalogMatch = SOLUTIONS_CATALOG.find(
    (s) => s.slug === slug || s.name.toLowerCase() === String(row.name || "").toLowerCase()
  );

  const benefits = row.benefits
    ? String(row.benefits)
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean)
    : catalogMatch?.benefits || [];

  const techStack = row.tech_stack
    ? String(row.tech_stack)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : catalogMatch?.techStack || [];

  return {
    id: row.id || slug,
    slug,
    name: row.name,
    group:
      catalogMatch?.group ||
      (["Design", "Marketing"].includes(row.category) ? "Creative & Digital" : "Software & Technology"),
    category: row.category || catalogMatch?.category || "Software & Systems",
    shortDesc: row.description || catalogMatch?.shortDesc || "",
    description: row.description || catalogMatch?.description || "",
    iconName: row.icon_name || catalogMatch?.iconName || "Layers",
    highlights: catalogMatch?.highlights || techStack.slice(0, 5),
    benefits,
    techStack,
    deliverables: catalogMatch?.deliverables || [
      "Requirements discovery & technical scoping",
      "Iterative design & engineering milestones",
      "Cross-device QA, deployment & handover",
    ],
    bentoKey: catalogMatch?.bentoKey,
    featuredOrder: row.display_order ?? catalogMatch?.featuredOrder ?? 50,
  };
}

export function mergeWithCatalog(cmsRows: any[] | null | undefined): SolutionDefinition[] {
  const mappedCms = (cmsRows || []).map(mapCmsServiceToSolution);
  if (mappedCms.length === 0) {
    return SOLUTIONS_CATALOG;
  }
  const seen = new Set(mappedCms.map((s) => s.slug));
  const extras = SOLUTIONS_CATALOG.filter((s) => !seen.has(s.slug));
  return [...mappedCms, ...extras];
}

