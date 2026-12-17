// Link: whether this box reaches Stakwork's.
import { Badge } from "@/components/ui/badge";
import { fmtWhen, type Status } from "../lib/view";
import { Section } from "./bits";

export function Link(props: { status: Status }) {
  const link = props.status.link;
  return (
    <Section title="Link">
      <div className="flex flex-col gap-1 text-sm">
        <div className="flex items-center gap-2">
          {link.ok ? <Badge>Working</Badge> : <Badge variant="destructive">Not working</Badge>}
          <span className="text-muted-foreground">Last check-in: {link.checkedAt ? fmtWhen(link.checkedAt) : "never"}</span>
        </div>
        {!link.ok && link.error ? <p className="text-destructive">{link.error}</p> : null}
        {link.lastError ? <p className="whitespace-pre-wrap text-muted-foreground">{link.lastError}</p> : null}
      </div>
    </Section>
  );
}
