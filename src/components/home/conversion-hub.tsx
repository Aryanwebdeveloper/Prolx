import Link from "next/link";
import { ArrowRight, ArrowUpRight, Calendar, Mail, MessageCircle, Rocket } from "lucide-react";
import { publicSettings } from "@/lib/public-settings";

export default async function ConversionHub() {
  const { email, whatsappUrl } = await publicSettings();

  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#004C48] via-[#073331] to-[#101B1D] py-8 sm:py-12 lg:py-16 text-white">
      <div aria-hidden className="prolx-grid-dark pointer-events-none absolute inset-0 opacity-60" />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#008E94]/25 blur-3xl"
      />

      <div className="wrap relative z-10">
        <div className="max-w-3xl">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[#7FD3C9]">
            Start a Conversation
          </span>
          <h2 className="mt-3 text-3xl font-semibold tracking-[-0.04em] text-white sm:text-5xl">
            Let&apos;s turn your business idea into technology.
          </h2>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#C6D5D7]">
            Have a project in mind, a business problem to solve or simply a few questions?
            Our team is here to help you explore the right solution. Your initial discovery
            conversation is free—no payment card or deposit required.
          </p>
        </div>

        {/* Four Clear Contact Pathways */}
        <div className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Start a Project */}
          <Link
            href="/contact"
            className="group flex flex-col justify-between rounded-2xl border border-white/20 bg-white p-6 text-[#101B1D] shadow-xl transition-all hover:-translate-y-1"
          >
            <div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF5F3] text-[#007068]">
                <Rocket size={20} />
              </span>
              <h3 className="mt-4 text-lg font-semibold">Start a project</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#52696B]">
                Share your goals, timeline, and requirements through our streamlined inquiry
                form.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#007068] group-hover:underline">
              Open project form
              <ArrowRight size={15} />
            </span>
          </Link>

          {/* 2. Book a Free Consultation */}
          <Link
            href="/book-consultation"
            className="group flex flex-col justify-between rounded-2xl border border-[#7FD3C9]/35 bg-[#007068] p-6 text-white shadow-xl transition-all hover:-translate-y-1 hover:bg-[#008E94]"
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white">
                  <Calendar size={20} />
                </span>
                <span className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#004C48]">
                  FREE
                </span>
              </div>
              <h3 className="mt-4 text-lg font-semibold">Book a free consultation</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#DCEFED]">
                Request a 30-minute discovery call to discuss your requirements with our team.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-white group-hover:underline">
              Select date &amp; time
              <ArrowRight size={15} />
            </span>
          </Link>

          {/* 3. Chat on WhatsApp */}
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="group flex flex-col justify-between rounded-2xl border border-white/15 bg-white/10 p-6 text-white backdrop-blur-xs transition-all hover:-translate-y-1 hover:border-[#7FD3C9]/50 hover:bg-white/15"
          >
            <div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-[#7FD3C9]">
                <MessageCircle size={20} />
              </span>
              <h3 className="mt-4 text-lg font-semibold">Chat on WhatsApp</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#C6D5D7]">
                Message our business team directly for quick questions or project follow-ups.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#7FD3C9] group-hover:underline">
              Message on WhatsApp
              <ArrowUpRight size={15} />
            </span>
          </a>

          {/* 4. Send an Email */}
          <a
            href={`mailto:${email}`}
            className="group flex flex-col justify-between rounded-2xl border border-white/15 bg-white/10 p-6 text-white backdrop-blur-xs transition-all hover:-translate-y-1 hover:border-[#7FD3C9]/50 hover:bg-white/15"
          >
            <div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-[#7FD3C9]">
                <Mail size={20} />
              </span>
              <h3 className="mt-4 text-lg font-semibold">Send an email</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#C6D5D7]">
                Share RFPs, documentation, or partnership inquiries directly with our inbox.
              </p>
            </div>
            <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#7FD3C9] group-hover:underline break-all">
              {email}
              <ArrowUpRight size={15} />
            </span>
          </a>
        </div>
      </div>
    </section>
  );
}

