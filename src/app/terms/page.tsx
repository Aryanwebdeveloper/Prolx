import { PublicPage } from "@/components/brand-layout";
import { brand, pageMeta } from "@/lib/brand";
export const metadata=pageMeta("/terms","Terms of Service","The terms governing the use of the PROLX website and services.");
const sections = [
  {
    id: "acceptance",
    title: "1. Acceptance of Terms",
    content: `By accessing and using the PROLX (SMC-PRIVATE) LIMITED website (prolx.cloud) and our services, you acknowledge that you have read, understood, and agree to be bound by these Terms of Service. If you do not agree with any part of these terms, you must not use our website or services.

These terms apply to all visitors, users, and others who access or use our services. We reserve the right to update or modify these terms at any time without prior notice.`,
  },
  {
    id: "services",
    title: "2. Services",
    content: `PROLX (SMC-PRIVATE) LIMITED provides digital technology services including but not limited to: website development, custom web applications, mobile app development, UI/UX design, graphic design, branding, e-commerce development, SaaS development, SEO optimization, digital marketing, cloud solutions, and website maintenance.

All services are provided based on individual project agreements, proposals, or contracts. Specific deliverables, timelines, and pricing are outlined in the project-specific documentation provided to each client.`,
  },
  {
    id: "project-agreements",
    title: "3. Project Agreements & Scope",
    content: `Each project engagement will be governed by a separate project agreement or proposal that outlines:
• Scope of work and deliverables
• Timeline and milestones
• Pricing and payment schedule
• Revision policy and change request process
• Intellectual property transfer terms

Changes to the agreed scope of work may result in additional charges and timeline adjustments. All change requests must be submitted in writing and agreed upon by both parties before implementation.`,
  },
  {
    id: "payment",
    title: "4. Payment Terms",
    content: `Standard payment terms are as follows:
• Starter/Standard projects: 50% upfront, 50% upon completion
• Custom/Enterprise projects: 30% upfront, 40% at midpoint, 30% upon completion
• Monthly maintenance plans: Billed monthly in advance

All invoices are due within 14 days of issue. Late payments may incur a 2% monthly service charge. We reserve the right to suspend or terminate services for accounts with outstanding balances exceeding 30 days.

We accept payments via bank transfer, credit card, and PayPal. All prices are quoted in the currency specified in the project proposal (PKR or USD).`,
  },
  {
    id: "intellectual-property",
    title: "5. Intellectual Property",
    content: `Upon full and final payment, all custom-developed code, design files, and assets created specifically for your project are transferred to you. This includes source code, design files (Figma, PSD, etc.), and any custom graphics or illustrations.

The following are excluded from the IP transfer:
• Pre-existing frameworks, libraries, and tools used in development
• Open-source components (governed by their respective licenses)
• Prolx proprietary tools, methodologies, and internal systems
• Generic components or templates that may be reused across projects

We retain the right to showcase completed projects in our portfolio unless otherwise agreed in writing.`,
  },
  {
    id: "client-responsibilities",
    title: "6. Client Responsibilities",
    content: `Clients are responsible for:
• Providing accurate and complete project requirements
• Timely feedback on deliverables (within 5 business days unless otherwise agreed)
• Providing necessary content, assets, and access credentials
• Reviewing and approving work at each milestone
• Ensuring all provided content does not infringe on third-party rights

Delays caused by the client in providing required materials or feedback may result in project timeline extensions and are not the responsibility of Prolx.`,
  },
  {
    id: "warranties",
    title: "7. Warranties & Disclaimers",
    content: `We warrant that our services will be performed in a professional and workmanlike manner consistent with industry standards. We provide a 30-day warranty period after project launch during which we will fix any bugs or defects in our deliverables at no additional cost.

EXCEPT AS EXPRESSLY SET FORTH HEREIN, OUR SERVICES ARE PROVIDED "AS IS" WITHOUT WARRANTIES OF ANY KIND, EITHER EXPRESS OR IMPLIED. We do not guarantee specific results, rankings, or business outcomes from our services.`,
  },
  {
    id: "limitation-liability",
    title: "8. Limitation of Liability",
    content: `To the maximum extent permitted by law, PROLX (SMC-PRIVATE) LIMITED shall not be liable for any indirect, incidental, special, consequential, or punitive damages, including but not limited to loss of profits, data, or business opportunities, arising from or related to our services.

Our total liability for any claim arising from our services shall not exceed the total amount paid by the client for the specific project giving rise to such claim.`,
  },
  {
    id: "confidentiality",
    title: "9. Confidentiality",
    content: `Both parties agree to keep confidential all non-public information shared during the course of the engagement. This includes business strategies, technical specifications, pricing, and any proprietary information.

Confidentiality obligations survive the termination of the business relationship for a period of 2 years.`,
  },
  {
    id: "termination",
    title: "10. Termination",
    content: `Either party may terminate a project engagement with 14 days' written notice. Upon termination:
• Client pays for all work completed up to the termination date
• Prolx delivers all completed work and materials
• Any non-refundable deposits are retained
• Ongoing maintenance agreements terminate at the end of the current billing cycle

For cause termination (material breach): the non-breaching party may terminate immediately upon written notice if the breach is not cured within 7 days of notification.`,
  },
  {
    id: "governing-law",
    title: "11. Governing Law",
    content: `These Terms of Service shall be governed by and construed in accordance with the laws of Pakistan. Any disputes arising from or related to these terms shall be resolved through arbitration in Abbottabad, Pakistan, in accordance with the Arbitration Act, 1940.`,
  },
  {
    id: "contact",
    title: "12. Contact Information",
    content: `For any questions regarding these Terms of Service, please contact us at:

• Email: ${brand.email}
• Address: PROLX (SMC-PRIVATE) LIMITED, Abbottabad, Pakistan`,
  },
];

export default function Page(){return <PublicPage section="Corporate" title="Terms of Service." intro="PROLX (SMC-PRIVATE) LIMITED"><div className="story">{sections.map(s=><section key={s.id} id={s.id}><h2>{s.title}</h2><p style={{whiteSpace:"pre-line"}}>{s.content}</p></section>)}</div></PublicPage>}
