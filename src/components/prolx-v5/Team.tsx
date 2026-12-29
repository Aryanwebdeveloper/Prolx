import { PublicIntro } from "./PublicIntro";
import { People, type Member } from "./People";
export function Team({
  members,
  failed = false,
}: {
  members: Member[];
  failed?: boolean;
}) {
  return (
    <PublicIntro label="Prolx" title="Meet our team.">
      {failed ? (
        <a href="/team">Couldn’t load the team. Try again</a>
      ) : (
        <People members={members} />
      )}
    </PublicIntro>
  );
}
