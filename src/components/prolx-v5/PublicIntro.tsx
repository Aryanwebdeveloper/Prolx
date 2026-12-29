import type { ReactNode } from "react";
import "./style.css";

export function PublicIntro({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <div className="px5">
      <div className="wrap px5-page">
        <span className="tag">
          <i />
          {label}
        </span>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </div>
    </div>
  );
}
