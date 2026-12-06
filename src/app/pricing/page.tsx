import { isMarketing2026Enabled } from "@/components/marketing-2026/flag";
import { faqPageJsonLd } from "@/components/marketing-2026/faq-jsonld";
import { PricingPage, PRICING_FAQ_ITEMS } from "@/components/marketing-2026/pages/PricingPage";
import LegacyPage from "./legacy-page";
import { InstituteManagedGate } from "@/components/b2b/workspace/ManagedByInstitute";

/**
 * Public marketing page for everyone, except a signed-in user in the institute workspace, who
 * sees "managed by your institute" instead (no prices). Server rendering is unchanged.
 */
export default function Pricing() {
  if (!isMarketing2026Enabled()) {
    return (
      <InstituteManagedGate waitForEntitlements={false} className="min-h-screen bg-background">
        <LegacyPage />
      </InstituteManagedGate>
    );
  }
  return (
    <>
      <InstituteManagedGate waitForEntitlements={false} className="min-h-screen bg-background">
        <PricingPage />
      </InstituteManagedGate>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqPageJsonLd(PRICING_FAQ_ITEMS)) }} />
    </>
  );
}
