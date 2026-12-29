import { connection } from "next/server";
import { PublicPage } from "@/components/brand-layout";
import Wizard from "@/components/consultation-wizard";
import { consultationDates } from "@/lib/consultation";
import { getBookedSlots } from "./actions";
import { pageMeta } from "@/lib/brand";

export const metadata = pageMeta(
  "/book-consultation",
  "Book a Consultation",
  "Schedule an introductory discovery call, project discussion, or technical consultation with PROLX."
);

export default async function Booking({
  searchParams,
}: {
  searchParams?: Promise<{ topic?: string }>;
}) {
  await connection();
  const [bookedSlots, resolvedParams] = await Promise.all([
    getBookedSlots(),
    searchParams ?? Promise.resolve<{ topic?: string }>({}),
  ]);
  const topic = resolvedParams?.topic === "academy" ? "academy" : undefined;

  return (
    <PublicPage
      section={topic === "academy" ? "Academy Demo & Consultation" : "Consultation"}
      title={
        topic === "academy"
          ? "Book your PROLX Academy demo session."
          : "Choose a meeting and time"
      }
      intro={
        topic === "academy"
          ? "Schedule a free introductory session to review upcoming training batches, mentorship structure, and track fit."
          : "Schedule an introductory conversation with our team to discuss your requirements, ask questions, and explore possible solutions."
      }
    >
      {!bookedSlots&&<p role="alert">Availability is unavailable. <a className="text-link" href="/contact">Contact us directly ↗</a></p>}<Wizard
        dates={consultationDates()}
        bookedSlots={bookedSlots??[]}
        initialTopic={topic}
      />
    </PublicPage>
  );
}
