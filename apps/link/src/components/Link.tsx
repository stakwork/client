// Link: connect this Stadeum to Stakwork with a one-time link code, check
// link health, rotate tokens, or unlink.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStrutClient } from "@strut/kit";
import { Check, Link2, Loader2, RefreshCw, RotateCw, Unlink as UnlinkIcon, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label as FieldLabel } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { STEP, fmtWhen, type Status } from "../lib/view";
import { ErrorLine, Label, Note, Section } from "./bits";

/** Peek at whether a pasted `stakwork-link:...` code has a blank `url` field. */
function codeNeedsStakworkUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.startsWith("stakwork-link:")) return false;
  const encoded = trimmed.slice("stakwork-link:".length).trim();
  if (!encoded) return false;
  try {
    const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const parsed = JSON.parse(atob(padded)) as Record<string, unknown>;
    return typeof parsed?.url !== "string" || !parsed.url.trim();
  } catch {
    return false;
  }
}

export function Link(props: { status: Status }) {
  const client = useStrutClient();
  const qc = useQueryClient();
  const link = props.status.link;

  const [code, setCode] = useState("");
  const [clientUrl, setClientUrl] = useState(link.publicUrl ?? "");
  const [stakworkUrl, setStakworkUrl] = useState("");
  const [busy, setBusy] = useState<"connect" | "test" | "rotate" | "unlink" | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!clientUrl && link.publicUrl) setClientUrl(link.publicUrl);
  }, [link.publicUrl, clientUrl]);

  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["stakwork", "status"] });
    await qc.refetchQueries({ queryKey: ["stakwork", "status"] });
  };

  const connect = async () => {
    if (!code.trim()) return;
    setBusy("connect");
    setError(null);
    setNotice(null);
    try {
      const res = await client.run<{ ok: true; customerId?: string; pingWarning?: string }>(STEP.connectLink, {
        code: code.trim(),
        ...(clientUrl.trim() ? { clientUrl: clientUrl.trim() } : {}),
        ...(stakworkUrl.trim() ? { stakworkUrl: stakworkUrl.trim() } : {}),
      });
      setCode("");
      setStakworkUrl("");
      setConfirmUnlink(false);
      setNotice(
        res?.pingWarning
          ? `Connected to Stakwork (${res.pingWarning}).`
          : "Connected to Stakwork.",
      );
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const testLink = async () => {
    setBusy("test");
    setError(null);
    setNotice(null);
    try {
      await refresh();
      setNotice("Link checked.");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const rotate = async () => {
    setBusy("rotate");
    setError(null);
    setNotice(null);
    setConfirmUnlink(false);
    try {
      await client.run(STEP.rotateLink, {
        ...(clientUrl.trim() ? { clientUrl: clientUrl.trim() } : {}),
      });
      setNotice("Tokens rotated — valid for 365 days.");
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const unlink = async () => {
    if (!confirmUnlink) {
      setError(null);
      setNotice(null);
      setConfirmUnlink(true);
      return;
    }
    setBusy("unlink");
    setError(null);
    setNotice(null);
    try {
      await client.run(STEP.unlink, {});
      setConfirmUnlink(false);
      setNotice("Unlinked from Stakwork.");
      await refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  if (link.ok) {
    return (
      <Section title="Link">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CardTitle className="text-base">Connected to Stakwork</CardTitle>
                <Badge data-testid="link-status-badge">Working</Badge>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void testLink()} data-testid="test-link-btn">
                  {busy === "test" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                  Test link
                </Button>
                <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => void rotate()} data-testid="rotate-link-btn">
                  {busy === "rotate" ? <Loader2 className="size-4 animate-spin" /> : <RotateCw className="size-4" />}
                  Rotate token
                </Button>
                <Button
                  size="sm"
                  variant={confirmUnlink ? "destructive" : "outline"}
                  disabled={busy !== null}
                  onClick={() => void unlink()}
                  data-testid="unlink-btn"
                >
                  {busy === "unlink" ? <Loader2 className="size-4 animate-spin" /> : <UnlinkIcon className="size-4" />}
                  {confirmUnlink ? "Confirm unlink" : "Unlink"}
                </Button>
                {confirmUnlink && (
                  <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmUnlink(false)} data-testid="cancel-unlink-btn">
                    <X className="size-4" /> Cancel
                  </Button>
                )}
              </div>
            </div>
            <CardDescription>This Stadeum is linked to Stakwork for human task handoffs.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {link.stakworkUrl && (
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Label>Stakwork URL</Label>
                  <div className="truncate font-mono text-xs" title={link.stakworkUrl} data-testid="link-stakwork-url">
                    {link.stakworkUrl}
                  </div>
                </div>
              )}
              {link.customerId && (
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Label>Customer ID</Label>
                  <div className="truncate font-mono text-xs" data-testid="link-customer-id">
                    {link.customerId}
                  </div>
                </div>
              )}
              {link.linkedAt && (
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Label>Linked</Label>
                  <div className="text-sm">{fmtWhen(link.linkedAt)}</div>
                </div>
              )}
              <div className="flex min-w-0 flex-col gap-0.5">
                <Label>Last check-in</Label>
                <div className="text-sm">{link.checkedAt ? fmtWhen(link.checkedAt) : "never"}</div>
              </div>
            </div>

            {!link.publicUrl && (
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor="rotate-client-url">This Stadeum's URL (needed to rotate tokens)</FieldLabel>
                <Input
                  id="rotate-client-url"
                  type="url"
                  value={clientUrl}
                  onChange={(e) => setClientUrl(e.target.value)}
                  placeholder="https://your-stadeum.example.com"
                  data-testid="client-url-input"
                />
              </div>
            )}

            <ErrorLine error={error} />
            {notice && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status" data-testid="link-notice">
                <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
                <span>{notice}</span>
              </div>
            )}
            {link.lastError && <Note className="whitespace-pre-wrap">Last check-in warning: {link.lastError}</Note>}
          </CardContent>
        </Card>
      </Section>
    );
  }

  const needsStakworkUrl = codeNeedsStakworkUrl(code);
  const hadLink = Boolean(link.stakworkUrl || link.customerId);

  return (
    <Section title="Link">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CardTitle className="text-base">Connect to Stakwork</CardTitle>
              <Badge variant="outline" data-testid="link-status-badge">
                Not linked
              </Badge>
            </div>
            {hadLink && (
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant={confirmUnlink ? "destructive" : "outline"}
                  disabled={busy !== null}
                  onClick={() => void unlink()}
                  data-testid="unlink-btn"
                >
                  {busy === "unlink" ? <Loader2 className="size-4 animate-spin" /> : <UnlinkIcon className="size-4" />}
                  {confirmUnlink ? "Confirm unlink" : "Unlink"}
                </Button>
                {confirmUnlink && (
                  <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => setConfirmUnlink(false)}>
                    <X className="size-4" /> Cancel
                  </Button>
                )}
              </div>
            )}
          </div>
          <CardDescription>
            Paste the one-time link code from your Stakwork admin to connect this Stadeum.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {hadLink && link.error && <ErrorLine error={link.error} />}
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor="link-code">One-time link code</FieldLabel>
            <Textarea
              id="link-code"
              rows={3}
              className="font-mono text-xs"
              placeholder="stakwork-link:..."
              value={code}
              onChange={(e) => setCode(e.target.value)}
              disabled={busy !== null}
              data-testid="link-code-input"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor="client-url">This Stadeum's URL</FieldLabel>
            <Input
              id="client-url"
              type="url"
              placeholder="https://your-stadeum.example.com"
              value={clientUrl}
              onChange={(e) => setClientUrl(e.target.value)}
              disabled={busy !== null}
              data-testid="client-url-input"
            />
            <Note>Stakwork uses this address to deliver task updates to your box.</Note>
          </div>

          {needsStakworkUrl && (
            <div className="flex flex-col gap-1.5">
              <FieldLabel htmlFor="stakwork-url">Stakwork URL</FieldLabel>
              <Input
                id="stakwork-url"
                type="url"
                placeholder="https://stakwork.stadeum.ai"
                value={stakworkUrl}
                onChange={(e) => setStakworkUrl(e.target.value)}
                disabled={busy !== null}
                data-testid="stakwork-url-input"
              />
              <Note>The pasted link code did not include a Stakwork server address.</Note>
            </div>
          )}

          <ErrorLine error={error} />
          {notice && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status" data-testid="link-notice">
              <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
              <span>{notice}</span>
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button disabled={busy !== null || !code.trim() || !clientUrl.trim()} onClick={() => void connect()} data-testid="connect-link-btn">
              {busy === "connect" ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              {busy === "connect" ? "Connecting…" : "Connect"}
            </Button>
          </div>
        </CardContent>
      </Card>
    </Section>
  );
}
