"use client";
import { useState } from "react";
import { Truck, ClipboardCheck, ReceiptText } from "lucide-react";
export const stages = [
  [
    "Dispatch",
    "Enter the transport order and assign a driver.",
    "Transport order",
    "Driver assigned",
  ],
  [
    "Driver",
    "Confirm delivery so the office knows the goods arrived.",
    "Assigned trip",
    "Delivery confirmed",
  ],
  [
    "Billing",
    "Use the completed delivery record to prepare the invoice.",
    "Delivery record",
    "Invoice preparation",
  ],
];
export function Workflow({ compact = false }) {
  const [i, set] = useState(0);
  const Icon = [Truck, ClipboardCheck, ReceiptText][i];
  return (
    <div className="workflow">
      {!compact && (
        <div>
          {stages.map(([label], n) => (
            <button key={label} aria-pressed={i === n} onClick={() => set(n)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div key={i} aria-live="polite">
        <small>
          <img
            className="inline-block mr-2"
            src="/brand/symbol.png"
            width={22}
            height={22}
            alt=""
          />
          MITMS · Workflow illustration
        </small>
        <Icon size={60} strokeWidth={1.4} />
        <b>
          {stages[i][2]} → {stages[i][3]}
        </b>
        {!compact && <p>{stages[i][1]}</p>}
      </div>
    </div>
  );
}
export function Feedback({
  review,
}: {
  review: { quote: string; excerpt: string; url: string; approval: string };
}) {
  const [full, set] = useState(false);
  if (!["preview", "approved"].includes(review.approval)) return null;
  return (
    <section className="feedback">
      <h2>Client feedback for Aryan Waheed</h2>
      <p>Founder, Prolx · Review on Fiverr</p>
      <blockquote>“{full ? review.quote : review.excerpt}”</blockquote>
      <button
        aria-expanded={full}
        onClick={(e) => {
          const quote = e.currentTarget.previousElementSibling as HTMLElement;
          const height = quote.offsetHeight;
          set(!full);
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
            requestAnimationFrame(() => {
              quote.animate(
                [
                  { height: height + "px", overflow: "hidden", opacity: 0.65 },
                  {
                    height: quote.offsetHeight + "px",
                    overflow: "hidden",
                    opacity: 1,
                  },
                ],
                { duration: 220, easing: "ease-out" },
              );
            });
        }}
      >
        {full ? "Show less" : "Read full review"}
      </button>{" "}
      <a href={review.url}>View Aryan’s Fiverr gig ↗</a>
    </section>
  );
}
