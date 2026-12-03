import { getPricingPlans } from "../pricing-actions";
import { PublicPage } from "@/components/brand-layout";
import PricingExplorer from "@/components/pricing-explorer";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/pricing",
  "Pricing and Proposals",
  "Compare published PROLX packages in PKR, USD, EUR, or GBP and request a proposal for custom software or SaaS."
);

export default async function Pricing() {
  const { data } = await getPricingPlans(true);

  return (
    <PublicPage
      section="Pricing"
      title="Transparent scope. Flexible proposals."
      intro="Compare our published website packages across supported regional currencies. Custom software, SaaS platforms, and enterprise systems are quoted based on your exact requirements."
    >
      <PricingExplorer plans={data || []} />
    </PublicPage>
  );
}
