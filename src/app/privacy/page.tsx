import { PublicPage } from "@/components/brand-layout";
import { brand, pageMeta } from "@/lib/brand";
export const metadata=pageMeta("/privacy","Privacy Policy","How PROLX handles information in its website and services.");
const sections = [
  {
    id: "info-collect",
    title: "1. Information We Collect",
    content: `We collect information you provide directly to us, including when you fill out a contact form, request a consultation, or apply for a position. This may include your name, email address, phone number, company name, project details, and any other information you choose to provide.

We also automatically collect certain technical information when you visit our website, such as your IP address, browser type, device information, pages visited, and time spent on our site. This data is collected through cookies and similar technologies.`,
  },
  {
    id: "info-use",
    title: "2. How We Use Your Information",
    content: `We use the information we collect to:
• Respond to your inquiries and fulfill your requests
• Provide project estimates and proposals
• Send you marketing communications (with your consent)
• Improve our website and services
• Analyze website usage and trends
• Comply with legal obligations
• Protect against fraudulent or unauthorized activity

We will not sell, rent, or share your personal information with third parties for their marketing purposes without your explicit consent.`,
  },
  {
    id: "cookies",
    title: "3. Cookies & Tracking Technologies",
    content: `Our website uses cookies and similar tracking technologies to enhance your browsing experience. These include:

• Essential Cookies: Required for the website to function properly.
• Analytics Cookies: Help us understand how visitors interact with our website (e.g., Google Analytics).
• Marketing Cookies: Used to deliver relevant advertisements (only if you opt in).

You can control cookie preferences through your browser settings. Disabling certain cookies may affect your experience on our website.`,
  },
  {
    id: "data-security",
    title: "4. Data Security",
    content: `We implement industry-standard security measures to protect your personal information, including encryption (SSL/TLS), secure data storage, access controls, and regular security audits. However, no method of transmission over the internet or electronic storage is 100% secure, and we cannot guarantee absolute security.`,
  },
  {
    id: "third-party",
    title: "5. Third-Party Services",
    content: `Our website may contain links to third-party websites or services that are not operated by us. We have no control over and assume no responsibility for the content, privacy policies, or practices of any third-party sites or services.

We use the following third-party services:
• Google Analytics (website analytics)
• Supabase (backend services and database)
• Vercel (hosting and deployment)
• Google Fonts (typography)`,
  },
  {
    id: "data-retention",
    title: "6. Data Retention",
    content: `We retain your personal information only for as long as necessary to fulfill the purposes outlined in this policy, unless a longer retention period is required by law. Contact form submissions are retained for up to 2 years. Newsletter subscription data is kept until you unsubscribe. Job applications are retained for 1 year after the position is filled.`,
  },
  {
    id: "your-rights",
    title: "7. Your Rights",
    content: `Depending on your location, you may have the right to:
• Access the personal information we hold about you
• Request correction of inaccurate data
• Request deletion of your personal information
• Object to processing of your personal information
• Request data portability
• Withdraw consent at any time

To exercise any of these rights, please contact us at ${brand.email}.`,
  },
  {
    id: "children",
    title: "8. Children's Privacy",
    content: `Our services are not directed to individuals under the age of 16. We do not knowingly collect personal information from children. If you believe we have collected information from a child, please contact us immediately, and we will take steps to remove that information.`,
  },
  {
    id: "changes",
    title: "9. Changes to This Policy",
    content: `We may update this Privacy Policy from time to time. We will notify you of any material changes by posting the new policy on this page and updating the "Last Updated" date. We encourage you to review this policy periodically for any changes.`,
  },
  {
    id: "contact",
    title: "10. Contact Us",
    content: `If you have any questions about this Privacy Policy, please contact us at:

• Email: ${brand.email}
• Address: PROLX (SMC-PRIVATE) LIMITED, Abbottabad, Pakistan`,
  },
];

export default function Page(){return <PublicPage section="Corporate" title="Privacy Policy." intro="PROLX (SMC-PRIVATE) LIMITED"><div className="story">{sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><p style={{whiteSpace:"pre-line"}}>{s.content}</p></section>)}</div></PublicPage>}
