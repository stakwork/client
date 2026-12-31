// Link: whether this box reaches Stakwork's, and Disconnect.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { STEP, fmtWhen, type Status } from "../lib/view";
import { ErrorLine, Section } from "./bits";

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
      <Disconnect />
    </Section>
  );
}

function Disconnect() {
  const client = useStrutClient();
  const qc = useQueryClient();
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const disconnect = async () => {
    setBusy(true);
    setError(null);
    try {
      await client.run(STEP.unlink, {});
      await qc.invalidateQueries({ queryKey: ["stakwork"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <ErrorLine error={error} />
      {asked ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm">Stop sending work to Stakwork?</span>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void disconnect()}>
            Disconnect
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setAsked(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="w-fit" onClick={() => setAsked(true)}>
          Disconnect
        </Button>
      )}
    </div>
  );
}
