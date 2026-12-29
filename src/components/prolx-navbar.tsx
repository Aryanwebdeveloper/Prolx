"use client";
import { recordPublicEvent } from "@/lib/public-events";
import Link from "next/link";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useAuthSession } from "./auth-session-context";
import { CurrencySelector } from "./currency-context";
const core = [
  ["Work", "/portfolio"],
  ["Services", "/services"],
  ["About", "/about"],
  ["Careers", "/careers"],
  ["Insights", "/blog"],
];
export default function Nav() {
  const { isAuthenticated } = useAuthSession();
  const portal = isAuthenticated ? "/dashboard" : "/sign-in";
  useEffect(() => {
    const record = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const a = event.target.closest("a");
      if (!a) return;
      const type =
        a.hostname === "wa.me"
          ? "whatsapp_click"
          : a.origin === location.origin && a.pathname.startsWith("/portfolio/")
            ? "case_study_open"
            : a.pathname === "/contact" &&
                new URL(a.href).searchParams.has("service")
              ? "service_inquiry"
              : a.pathname === "/contact" ||
                  a.protocol === "mailto:" ||
                  a.protocol === "tel:"
                ? "contact_click"
                : null;
      if (type) recordPublicEvent(type);
    };
    document.addEventListener("click", record);
    return () => document.removeEventListener("click", record);
  }, []);
  const sheet = useRef<HTMLDialogElement>(null);
  const moreDetailsRef = useRef<HTMLDetailsElement>(null);
  const [open, set] = useState(false);

  // Close native <details> menus on Escape, outside click, and route selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && moreDetailsRef.current?.open) {
        moreDetailsRef.current.open = false;
      }
    };
    const onPointerDown = (e: PointerEvent) => {
      const el = moreDetailsRef.current;
      if (el?.open && e.target instanceof Node && !el.contains(e.target)) {
        el.open = false;
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);
  useEffect(() => {
    const el = sheet.current!;
    if (!open) return;
    const saved = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    history.pushState({ ...history.state, prolxMenu: true }, "", location.href);
    const close = () => set(false);
    const resize = () => {
      if (innerWidth >= 860) close();
    };
    addEventListener("popstate", close);
    addEventListener("resize", resize);
    addEventListener("orientationchange", close);
    return () => {
      el.close();
      document.body.style.overflow = saved;
      removeEventListener("popstate", close);
      removeEventListener("resize", resize);
      removeEventListener("orientationchange", close);
      if (history.state?.prolxMenu) history.back();
    };
  }, [open]);
  return (
    <header className="vnav">
      <div className="vw">
        <Link href="/" aria-label="Prolx home">
          <img width="136" height="29" src="/brand/prolx.png" alt="Prolx" />
        </Link>
        <nav>
          {core.map(([name, url]) => (
            <Link key={url} href={url}>
              {name}
            </Link>
          ))}
        </nav>
        <nav>
          <Link href={portal}>Portal ↗</Link>
          <Link className="vbtn" href="/contact">
            Start a project <ArrowUpRight size={18} />
          </Link>
        </nav>
        <button aria-expanded={open} onClick={() => set(true)}>
          Menu <Menu size={20} />
        </button>
      </div>
      <dialog
        ref={sheet}
        aria-label="Navigation"
        onCancel={(e) => {
          e.preventDefault();
          set(false);
        }}
        onClick={(e) => {
          if (e.target === sheet.current) set(false);
        }}
      >
        <div
          className="vw"
          onClick={(e) => {
            const link = (e.target as Element).closest("a");
            if (link && link.origin === location.origin) {
              if (moreDetailsRef.current) moreDetailsRef.current.open = false;
              e.preventDefault();
              location.replace(link.href);
            }
          }}
        >
          <button onClick={() => set(false)}>
            Close <X />
          </button>
          {[
            ...core.slice(0, 4),
            ["Contact", "/contact"],
            ["Portal", portal],
          ].map(([label, url]) => (
            <a key={url} href={url}>
              {label} ↗
            </a>
          ))}
          <details ref={moreDetailsRef}>
            <summary>More</summary>
            {[
              "pricing",
              "blog",
              "team",
              "careers",
              "academy",
              "corporate",
              "certificates",
              "support",
              "faqs",
            ].map((x) => (
              <a key={x} href={"/" + x}>
                {x === "blog" ? "Insights" : x}
              </a>
            ))}
            <CurrencySelector compact />
          </details>
          <a href="https://wa.me/923300356046">WhatsApp ↗</a>
        </div>
      </dialog>
    </header>
  );
}
