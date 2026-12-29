import { office } from "./location";
import "./style.css";

export function Office() {
  return (
    <address className="px5-office">
      <strong>Prolx office</strong>
      <span>{office}</span>
      <a href="/corporate#certificate">Company registration ↗</a>
    </address>
  );
}
