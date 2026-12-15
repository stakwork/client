// The page's small parts, copied from Stakwork's own admin page
// (stakwork/stakwork apps/admin/src/components/bits.tsx) so the two look
// alike.
import { type ReactNode } from "react";
import { AlertCircle, ChevronLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { errorText } from "../lib/view";

export function Section(props: { title: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-3", props.className)}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-semibold">{props.title}</h2>
        {props.aside && <div className="ml-auto flex flex-wrap items-center gap-2">{props.aside}</div>}
      </div>
      {props.children}
    </section>
  );
}

export function Label(props: { children: ReactNode; title?: string }) {
  return (
    <div className="text-xs font-medium tracking-wide text-muted-foreground uppercase" title={props.title}>
      {props.children}
    </div>
  );
}

/** A refusal or a failure, in its words. */
export function ErrorLine(props: { error: unknown; className?: string }) {
  if (!props.error) return null;
  return (
    <div className={cn("flex items-start gap-2 rounded-md border border-destructive/40 p-3 text-sm text-destructive", props.className)} role="alert">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{errorText(props.error)}</span>
    </div>
  );
}

export function Loading(props: { children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" /> {props.children ?? "Reading…"}
    </div>
  );
}

export function Empty(props: { children: ReactNode }) {
  return <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">{props.children}</p>;
}

/** A line of muted text. */
export function Note(props: { children: ReactNode; className?: string }) {
  return <p className={cn("text-xs text-muted-foreground", props.className)}>{props.children}</p>;
}

/** Back from a detail to its list. */
export function Back(props: { onClick: () => void; children?: ReactNode }) {
  return (
    <Button variant="ghost" size="sm" className="-ml-2 w-fit" onClick={props.onClick}>
      <ChevronLeft /> {props.children ?? "Back"}
    </Button>
  );
}

/** A JSON value as a tree: objects and lists fold open, values in a line. */
export function JsonTree(props: { value: unknown; name?: string; depth?: number }) {
  const { value, name } = props;
  const depth = props.depth ?? 0;
  const key = name !== undefined ? <span className="text-muted-foreground">{name}: </span> : null;
  if (value === null || typeof value !== "object") {
    return (
      <div className="font-mono text-xs break-all">
        {key}
        <span className={typeof value === "string" ? "text-emerald-700 dark:text-emerald-400" : ""}>{JSON.stringify(value)}</span>
      </div>
    );
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value as Record<string, unknown>);
  const shape = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;
  return (
    <details open={depth < 2} className="font-mono text-xs">
      <summary className="cursor-pointer select-none">
        {key}
        <span className="text-muted-foreground">{shape}</span>
      </summary>
      <div className="ml-3 border-l pl-2">
        {entries.map(([k, v]) => (
          <JsonTree key={k} name={k} value={v} depth={depth + 1} />
        ))}
      </div>
    </details>
  );
}

/** A small figure: a label over a number. */
export function Figure(props: { label: string; value: ReactNode; title?: string; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-0.5", props.className)} title={props.title}>
      <Label>{props.label}</Label>
      <div className="text-lg font-semibold tabular-nums">{props.value}</div>
    </div>
  );
}

/** One number a person reads at a glance: the number, what it counts, and a line under it. */
export function Stat(props: { value: ReactNode; label: string; note?: ReactNode; title?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5" title={props.title}>
      <div className="text-2xl leading-tight font-semibold tabular-nums">{props.value}</div>
      <div className="text-sm font-medium">{props.label}</div>
      {props.note && <div className="text-xs text-muted-foreground">{props.note}</div>}
    </div>
  );
}

/** A count beside a tab's or a heading's words. */
export function Count(props: { n: number; warn?: boolean; label?: string }) {
  return (
    <span
      aria-label={props.label}
      className={cn("inline-grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums", props.warn ? "bg-amber-500/20 text-amber-700 dark:text-amber-400" : "bg-muted text-foreground")}
    >
      {props.n.toLocaleString("en-US")}
    </span>
  );
}

/** A filter as a pill: pressed is the one in force; `count` beside its words. */
export function Chip(props: { on: boolean; onClick: () => void; children: ReactNode; count?: number | undefined }) {
  return (
    <button
      type="button"
      aria-pressed={props.on}
      onClick={props.onClick}
      className={cn("inline-flex h-8 items-center gap-2 rounded-full border px-3 text-sm font-medium transition-colors", props.on ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}
    >
      {props.children}
      {props.count !== undefined && <span className={cn("font-normal tabular-nums", !props.on && "text-muted-foreground")}>{props.count.toLocaleString("en-US")}</span>}
    </button>
  );
}
