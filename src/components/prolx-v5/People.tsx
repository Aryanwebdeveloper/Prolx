import "./style.css";
import { PersonAvatar } from "./PersonAvatar";

export type Member = {
  id: string;
  full_name: string;
  photo_url?: string | null;
  is_active?: boolean | null;
  is_visible?: boolean | null;
  publication_status?: string | null;
};

function cleanName(raw: string): string {
  return raw
    .trim()
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

export function People({
  members,
  limit,
}: {
  members: Member[];
  limit?: number;
}) {
  const visible = members
    .filter(
      (m) =>
        m.full_name?.trim() &&
        m.is_visible !== false &&
        m.is_active !== false &&
        (!m.publication_status || m.publication_status === "published")
    )
    .slice(0, limit);

  if (!visible.length) return <p>Team profiles are temporarily unavailable.</p>;

  return (
    <div className="people">
      {visible.map((m) => {
        const name = cleanName(m.full_name);
        const parts = name.split(/\s+/).filter(Boolean);
        const initials =
          parts.length >= 2
            ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
            : (parts[0] || "PL").slice(0, 2).toUpperCase();
        const isAryan = name.toLowerCase() === "aryan waheed";
        const photo = m.photo_url?.trim() || (isAryan ? "/prolx-v5/aryan.webp" : null);
        const fallbackPhoto = isAryan ? "/prolx-v5/aryan.webp" : null;
        return (
          <div className="person" key={m.id}>
            <PersonAvatar
              photo={photo}
              fallbackPhoto={fallbackPhoto}
              initials={initials}
            />
            {name}
          </div>
        );
      })}
    </div>
  );
}
