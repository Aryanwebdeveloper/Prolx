import { people, localPreview } from "@/lib/public-directory";
import { PeopleGridInteractive } from "./public-people-grid";
import Link from "next/link";

export async function People({ compact = false }: { compact?: boolean }) {
  const { data, error } = await people();
  if (error)
    return (
      <p role="alert">
        The directory could not load.{" "}
        <a className="text-link" href="/team">
          Retry Team
        </a>
      </p>
    );
  if (!data.length) return <p>No public team profiles are available yet.</p>;
  const rows = compact
    ? data.filter((m) => m.feature_on_homepage).slice(0, 3)
    : data;

  return (
    <div>
      {localPreview && <small>Local preview · Public directory</small>}
      <PeopleGridInteractive
        rows={rows.map((m) => ({
          full_name: m.full_name,
          role: m.role,
          bio: m.bio,
          photo_url: m.photo_url,
        }))}
      />
      {compact && (
        <Link className="text-link" href="/team">
          Meet the team ↗
        </Link>
      )}
    </div>
  );
}
