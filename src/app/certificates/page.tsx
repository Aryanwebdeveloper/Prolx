import { PublicPage } from "@/components/brand-layout";
import CertificatesPage from "@/components/certificates-page";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/certificates",
  "Verify a PROLX Certificate",
  "Verify the authenticity and current status of an employee, internship, or Academy certificate issued by PROLX."
);

export default function Certificates() {
  return (
    <PublicPage
      section="Credentials"
      title="Verify a PROLX Certificate"
      intro="Enter a certificate identification number to confirm the authenticity and current status of a certificate issued by PROLX."
    >
      <CertificatesPage />
    </PublicPage>
  );
}
