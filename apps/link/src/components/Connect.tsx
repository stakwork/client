// Connect: the whole page on a box that is not linked with Stakwork's. An
// admin asks, Stakwork's staff approve, and the page becomes the work.
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { STEP, type Status } from "../lib/view";
import { ErrorLine } from "./bits";

export function Connect(props: { link: Status["link"] }) {
  const { link } = props;
  const client = useStrutClient();
  const qc = useQueryClient();
  const [company, setCompany] = useState("");
  const [url, setUrl] = useState(link.url ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const run = async (step: string, config: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await client.run(step, config);
      await qc.invalidateQueries({ queryKey: ["stakwork", "status"] });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  if (link.askedAt)
    return (
      <section className="flex max-w-md flex-col gap-4" data-testid="connect-waiting">
        <div className="flex items-center gap-2 text-sm" role="status">
          <Loader2 className="size-4 animate-spin text-muted-foreground" /> Waiting for Stakwork to approve
        </div>
        <ErrorLine error={error} />
        <Button size="sm" variant="outline" className="w-fit" disabled={busy} onClick={() => void run(STEP.unlink, {})}>
          Cancel
        </Button>
      </section>
    );
  return (
    <form
      className="flex max-w-md flex-col gap-4"
      data-testid="connect"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void run(STEP.connect, { company: company.trim(), url: url.trim() });
      }}
    >
      {link.refused && <p className="text-sm text-destructive">Stakwork turned down your request.</p>}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="company">Company</Label>
        <Input id="company" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Acme" maxLength={120} required disabled={busy} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="url">Your Stadeum's address</Label>
        <Input id="url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://stadeum.example.com" required disabled={busy} />
      </div>
      <ErrorLine error={error} />
      <Button type="submit" className="w-fit" disabled={busy || !company.trim() || !url.trim()}>
        {busy && <Loader2 className="animate-spin" />} Connect to Stakwork
      </Button>
    </form>
  );
}
