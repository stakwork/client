// An answer's pages and its verdict, as Stakwork's own admin page shows them
// (stakwork/stakwork apps/admin/src/components/review.tsx): every page a
// small numbered thumbnail, read as it scrolls into view; one page large
// with previous and next; and OK or Send back for an answer that waits for
// this box's OK. A thumbnail is the page's small copy (at most 360 px),
// read through this package's `task-file { small }`: fifty pages are never
// fifty full pictures.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlignLeft, Check, ChevronLeft, ChevronRight, FileText, Image as ImageIcon, X } from "lucide-react";
import { useStrutClient } from "@strut/kit";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { STEP, isPicture, type SentFile, type TaskFile } from "../lib/view";
import { ErrorLine, Loading, Note } from "./bits";

/** Whether the element has come into view, once (`on` false: never asked). */
export function useSeen<T extends Element>(on: boolean) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!on || seen || !el) return;
    if (typeof IntersectionObserver === "undefined") return setSeen(true);
    const watch = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setSeen(true));
    watch.observe(el);
    return () => watch.disconnect();
  }, [on, seen]);
  return [ref, seen] as const;
}

/** One file of a task, read once: the whole file, or (`small`) a picture's small copy. */
function useTaskFile(o: { task: string; path: string; small?: boolean; enabled: boolean }) {
  const client = useStrutClient();
  return useQuery({
    queryKey: ["stakwork", "file", o.task, o.path, o.small ? "small" : "whole"],
    queryFn: () => client.run<TaskFile>(STEP.file, { task: o.task, path: o.path, ...(o.small ? { small: true } : {}) }),
    enabled: o.enabled,
    staleTime: Infinity,
    retry: false,
  });
}

/** Where a picture read through `useTaskFile` draws from: its bytes. */
function pictureSrc(f: TaskFile | undefined): string | undefined {
  return f?.base64 && f.mediaType.startsWith("image/") ? `data:${f.mediaType};base64,${f.base64}` : undefined;
}

/** A task's picture in a box of the size `className` gives it, read (its
 *  small copy) when it scrolls into view: cut to fill the box (`fit`: shown
 *  whole). With no `file`, a plain box: an answer with no picture
 *  (`words`: one of fields alone), or (`dashed`) no answer at all. */
export function Thumb(props: { task: string; file?: { path: string; mediaType?: string; name?: string } | undefined; className?: string; fit?: boolean; dashed?: boolean; words?: boolean }) {
  const [box, seen] = useSeen<HTMLSpanElement>(!!props.file);
  const q = useTaskFile({ task: props.task, path: props.file?.path ?? "", small: true, enabled: !!props.file && seen });
  const src = pictureSrc(q.data);
  return (
    <span
      ref={box}
      aria-hidden={!src}
      className={cn("relative grid shrink-0 place-items-center overflow-hidden rounded-md text-muted-foreground", props.dashed ? "border border-dashed" : "bg-muted", props.className)}
    >
      {src ? (
        <img alt={props.file?.name ?? "A page"} className={cn("absolute inset-0 h-full w-full", props.fit ? "object-contain" : "object-cover")} src={src} />
      ) : props.file && !q.error && !q.data ? (
        <span className="absolute inset-0 animate-pulse bg-muted-foreground/10" />
      ) : props.dashed ? null : props.words ? (
        <AlignLeft className="size-4 opacity-60" />
      ) : (
        <ImageIcon className="size-4 opacity-60" />
      )}
    </span>
  );
}

/** One file that is not a picture: its name, and a click reads it (text shown, anything else to save). */
export function TaskFileView(props: { task: string; file: SentFile }) {
  const [open, setOpen] = useState(false);
  const q = useTaskFile({ task: props.task, path: props.file.path, enabled: open });
  const f = q.data;
  const name = props.file.name || props.file.path.split("/").pop() || props.file.path;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <button type="button" className="flex w-fit items-center gap-1.5 text-left text-sm font-medium break-all underline-offset-2 hover:underline" title={props.file.path} onClick={() => setOpen((o) => !o)}>
        <FileText className="size-4 shrink-0" /> {name}
      </button>
      {open &&
        (q.error ? (
          <ErrorLine error={q.error} />
        ) : !f ? (
          <Loading />
        ) : f.text !== undefined ? (
          <pre className="max-h-96 overflow-auto rounded-md bg-muted p-2 font-mono text-xs whitespace-pre-wrap">{f.text}</pre>
        ) : f.base64 ? (
          <a className="text-sm underline" download={name} href={`data:${f.mediaType};base64,${f.base64}`}>
            Download{f.bytes !== undefined && ` (${f.bytes.toLocaleString("en-US")} bytes)`}
          </a>
        ) : null)}
      {f?.truncated && <Note>Cut at the size a page can be handed.</Note>}
    </div>
  );
}

/** A task's pictures as a grid of small pages, in order and numbered, each
 *  read as it scrolls into view: a scan of hundreds of pages reads the ones
 *  in sight. One opens large over the page; the arrows turn to the next. */
export function PageGrid(props: { task: string; files: Array<{ path: string; mediaType?: string; name?: string }> }) {
  const [at, setAt] = useState<number | null>(null);
  return (
    <>
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-3">
        {props.files.map((f, i) => (
          <li key={f.path}>
            <button type="button" className="flex w-full cursor-zoom-in flex-col gap-1 text-left" title={f.name ?? f.path.split("/").pop()} onClick={() => setAt(i)}>
              <Thumb task={props.task} file={f} fit className="aspect-[3/4] w-full" />
              <span className="text-xs text-muted-foreground tabular-nums">{i + 1}</span>
            </button>
          </li>
        ))}
      </ol>
      {at !== null && <PageView task={props.task} files={props.files} at={at} go={setAt} />}
    </>
  );
}

/** One page large over everything: ← and → turn pages, Esc or a click
 *  outside it closes. The next page is read ahead. */
export function PageView(props: { task: string; files: Array<{ path: string; mediaType?: string; name?: string }>; at: number; go: (at: number | null) => void }) {
  const { at, go } = props;
  const last = props.files.length - 1;
  const file = props.files[at]!;
  const next = props.files[at + 1];
  const q = useTaskFile({ task: props.task, path: file.path, enabled: true });
  // The next page read ahead, so turning to it shows it at once.
  useTaskFile({ task: props.task, path: next?.path ?? "", enabled: !!next });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") go(null);
      else if (e.key === "ArrowLeft" && at > 0) go(at - 1);
      else if (e.key === "ArrowRight" && at < last) go(at + 1);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [at, last, go]);
  const src = pictureSrc(q.data);
  const name = file.name ?? file.path.split("/").pop() ?? file.path;
  const turn = "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-30";
  return (
    <div role="dialog" aria-modal="true" aria-label={`Page ${at + 1} of ${last + 1}`} className="fixed inset-0 z-50 flex flex-col gap-3 bg-black/85 p-4" onClick={() => go(null)}>
      <div className="flex items-center gap-3 text-sm text-white">
        <span className="font-medium tabular-nums">
          {at + 1} of {last + 1}
        </span>
        <span className="truncate text-white/60">{name}</span>
        <button type="button" aria-label="Close" className="ml-auto grid size-9 place-items-center rounded-full hover:bg-white/10" onClick={() => go(null)}>
          <X className="size-5" />
        </button>
      </div>
      {/* The page fits the room left under the line above, whole, never stretched. */}
      <div className="relative min-h-0 flex-1">
        {q.error ? (
          <div className="grid h-full place-items-center">
            <ErrorLine error={q.error} />
          </div>
        ) : src ? (
          <img alt={`Page ${at + 1}`} src={src} className="absolute inset-0 m-auto max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
        ) : (
          <div className="grid h-full place-items-center text-white/70">
            <Loading />
          </div>
        )}
        <button type="button" aria-label="Previous page" className={cn(turn, "left-0")} disabled={at === 0} onClick={(e) => (e.stopPropagation(), go(at - 1))}>
          <ChevronLeft className="size-6" />
        </button>
        <button type="button" aria-label="Next page" className={cn(turn, "right-0")} disabled={at === last} onClick={(e) => (e.stopPropagation(), go(at + 1))}>
          <ChevronRight className="size-6" />
        </button>
      </div>
    </div>
  );
}

/** One picture shown large in place (an answer with a single picture). */
export function OnePicture(props: { task: string; file: SentFile }) {
  const [box, seen] = useSeen<HTMLDivElement>(true);
  const [open, setOpen] = useState(false);
  const q = useTaskFile({ task: props.task, path: props.file.path, enabled: seen });
  const src = pictureSrc(q.data);
  return (
    <div ref={box} className="flex min-w-0 flex-col gap-1.5">
      {q.error ? (
        <ErrorLine error={q.error} />
      ) : src ? (
        <button type="button" className="w-fit max-w-full cursor-zoom-in" onClick={() => setOpen(true)} title="Full size">
          <img alt={props.file.name} src={src} className="max-h-[32rem] max-w-full rounded-md object-contain" />
        </button>
      ) : (
        <div className="h-80 w-full max-w-sm animate-pulse rounded-md bg-muted" />
      )}
      {open && <PageView task={props.task} files={[props.file]} at={0} go={(at) => at === null && setOpen(false)} />}
    </div>
  );
}

/** Whether a file is drawn as a picture. */
export const pictureFile = (f: { path: string; mediaType?: string }): boolean => isPicture(f.path, f.mediaType);

/** A verdict as a mark: a word and a sign, never the colour alone. */
export function VerdictBadge(props: { ok: boolean }) {
  return props.ok ? (
    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
      <Check className="size-3" strokeWidth={3} /> OK
    </span>
  ) : (
    <span className="inline-flex w-fit items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">
      <X className="size-3" strokeWidth={3} /> Sent back
    </span>
  );
}

/** An answer that waits for this box's OK: Mark OK, or Send back with a
 *  reason, which the worker reads (an app frame has no prompt, so the
 *  reason is a line in the page). */
export function ReviewControl(props: { busy: boolean; onReview: (ok: boolean, why?: string) => void }) {
  const [sending, setSending] = useState(false);
  const [why, setWhy] = useState("");
  if (sending) {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        <input
          autoFocus
          aria-label="Why it goes back"
          className="h-10 w-full min-w-0 rounded-md border bg-background px-2 text-sm"
          placeholder="What to fix"
          value={why}
          onChange={(e) => setWhy(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setSending(false);
            if (e.key === "Enter" && why.trim()) props.onReview(false, why.trim());
          }}
        />
        <div className="flex gap-1.5">
          <Button variant="destructive" className="flex-1" disabled={props.busy || !why.trim()} onClick={() => props.onReview(false, why.trim())}>
            Send back
          </Button>
          <Button variant="ghost" onClick={() => setSending(false)}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Button className="w-full" disabled={props.busy} onClick={() => props.onReview(true)}>
        <Check strokeWidth={2.5} /> Mark OK
      </Button>
      <Button variant="outline" className="w-full" disabled={props.busy} onClick={() => setSending(true)}>
        <X className="text-destructive" strokeWidth={2.5} /> Send back, with a reason
      </Button>
    </div>
  );
}
