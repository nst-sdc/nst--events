"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import { Bell, Search, WifiOff, X } from "lucide-react";
import { tekronFestId } from "@/lib/tekron-staff";
import { tekronFetch } from "@/lib/tekron-fetch";

const base = "/tekron/staff";
type Access = { id: string; caps: Record<string, boolean> };
type Item = { title: string; detail: string; href: string };
type Notice = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

function destinations({ caps }: Access): Item[] {
  const desk = caps["fest.ops"]
    ? "src"
    : caps["staff.appoint_subhead"]
      ? "head"
      : caps["support.manage"]
        ? "subhead"
        : "volunteer";
  const links: [string, string, string?][] = [
    ["", "Portal"],
    [desk, "My console"],
    ["operations", "Operations"],
    ["desk", "Participant desk", "cms.manage"],
    ["sessions", "My sessions"],
    ["tasks", "Tasks"],
    ["shifts", "Shifts"],
    ["incidents", "Incidents"],
    ["checkin", "Gate", "checkin.perform"],
    ["events", "Events", "cms.manage"],
    ["payments", "Payments", "payment.view_status"],
    ["refunds", "Refunds", "refund.view_history"],
    ["results", "Results", "results.publish"],
    ["audit", "Activity", "audit.view"],
    ["#support", "Support", "support.manage"],
  ];
  if (caps["swag.manage"] && !caps["checkin.perform"])
    links.push(["checkin?mode=swag", "Kits"]);
  return links
    .filter(([, , cap]) => !cap || caps[cap])
    .map(([path, title]) => ({
      title,
      detail: "Quick action",
      href: base + (path && !path.startsWith("#") ? "/" : "") + path,
    }));
}

async function read(path: string, signal: AbortSignal) {
  const res = await tekronFetch("/v1/" + path, { signal });
  if (!res.ok) throw new Error("Request failed");
  return res.json();
}

function Finder({ access }: { access: Access }) {
  const path = usePathname();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [message, setMessage] = useState("Loading records…");
  useEffect(() => {
    const c = new AbortController();
    const get = (path: string) => read("staff/" + path, c.signal);
    const scope = "?festId=" + encodeURIComponent(access.id);
    const sources: Promise<Item[]>[] = [
      get("events" + scope).then(({ events }) =>
        (events ?? []).map((e: { title: string; id: string }) => ({
          title: e.title,
          detail: "Event",
          href: access.caps["cms.manage"]
            ? base + "/desk?eventId=" + encodeURIComponent(e.id)
            : access.caps["checkin.perform"]
              ? base + "/checkin?eventId=" + encodeURIComponent(e.id)
              : base + "#events",
        })),
      ),
      get("tasks?festSlug=tekron").then(({ tasks }) =>
        (tasks ?? []).map(
          (t: { title: string; assigneeName: string; status: string }) => ({
            title: t.title,
            detail: ["Task", t.assigneeName, t.status]
              .filter(Boolean)
              .join(" · "),
            href: base + "/tasks",
          }),
        ),
      ),
      get("shifts?festSlug=tekron").then(({ shifts }) =>
        (shifts ?? []).map(
          (s: { title: string; assignedName: string; venue: string }) => ({
            title: s.title,
            detail: ["Shift", s.assignedName, s.venue]
              .filter(Boolean)
              .join(" · "),
            href: base + "/shifts",
          }),
        ),
      ),
    ];
    if (access.caps["dept.ops"] || access.caps["fest.ops"])
      sources.push(
        get("roster" + scope).then(({ members }) =>
          (members ?? [])
            .filter((m: { active: boolean }) => m.active)
            .map(
              (m: {
                fullName: string;
                email: string;
                festRole: string;
                departmentName: string;
              }) => ({
                title: m.fullName || m.email,
                detail: [m.festRole, m.departmentName]
                  .filter(Boolean)
                  .join(" · "),
                href: base + "#roster",
              }),
            ),
        ),
      );
    if (access.caps["support.manage"])
      sources.push(
        get("support/tickets" + scope).then(({ tickets }) =>
          (tickets ?? []).map((t: { subject: string; status: string }) => ({
            title: t.subject,
            detail: "Support · " + t.status,
            href: base + "#support",
          })),
        ),
      );
    void Promise.allSettled(sources).then((results) => {
      if (c.signal.aborted) return;
      setItems(
        results.flatMap((r) => (r.status === "fulfilled" ? r.value : [])),
      );
      setMessage(
        results.some((r) => r.status === "rejected")
          ? "Some records are unavailable."
          : "",
      );
    });
    return () => c.abort();
  }, [access]);
  const q = query.trim().toLowerCase();
  const matches = [...destinations(access), ...items].filter((i) =>
    (i.title + " " + i.detail).toLowerCase().includes(q),
  );
  if (q && access.caps["cms.manage"])
    matches.unshift({
      title: "Find participant, team or ticket",
      detail: "Select event in participant desk",
      href: base + "/desk?q=" + encodeURIComponent(query),
    });
  if (q && access.caps["payment.view_status"])
    matches.unshift({
      title: "Search payments",
      detail: "Participant or order",
      href: base + "/payments?q=" + encodeURIComponent(query),
    });
  return (
    <>
      <input
        autoFocus
        type="search"
        aria-label="Search staff workspace"
        placeholder="Search tools, events, people and duties"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="my-3 w-full rounded-lg border border-slate-600 bg-slate-950 p-3"
      />
      <p role="status" className="text-xs text-slate-400">
        {message ||
          (matches.length > 40
            ? "Showing the first 40 matches. Refine your search."
            : matches.length + " matches")}
      </p>
      {matches.slice(0, 40).map((item, i) => {
        // The gate and desk read their initial event and filters on mount.
        const Destination = item.href.startsWith(path + "?") ? "a" : Link;
        return (
          <Destination
            key={i}
            href={item.href}
            className="block break-words rounded-lg p-3 hover:bg-slate-800"
          >
            {item.title}
            <span className="block text-xs text-slate-400">{item.detail}</span>
          </Destination>
        );
      })}
    </>
  );
}

function Inbox({ refresh }: { refresh: () => void }) {
  const [rows, setRows] = useState<Notice[]>([]);
  const [message, setMessage] = useState("Loading notifications…");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    read("notifications", c.signal)
      .then(({ data }) => {
        if (!c.signal.aborted) {
          setRows(data ?? []);
          setMessage(data?.length ? "" : "No notifications.");
        }
      })
      .catch(() => setMessage("Unable to load notifications."));
    return () => c.abort();
  }, []);
  async function mark(id: string) {
    setBusy(true);
    try {
      const res = await tekronFetch(
        "/v1/notifications/" + encodeURIComponent(id) + "/read",
        { method: "PATCH" },
      );
      if (!res.ok) throw new Error();
      setRows((old) =>
        old.map((n) =>
          n.id === id ? { ...n, read_at: new Date().toISOString() } : n,
        ),
      );
      setMessage("");
      refresh();
    } catch {
      setMessage("Unable to mark notification as read.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p role="status">{message}</p>
      {rows.map((n) => (
        <article
          key={n.id}
          className="space-y-1 border-b border-slate-700 py-3"
        >
          <h3 className="font-bold">{n.title}</h3>
          <p className="break-words text-sm text-slate-300">{n.body}</p>
          <time className="text-xs text-slate-400">
            {new Date(n.created_at).toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}{" "}
            IST
          </time>
          {!n.read_at && (
            <button
              disabled={busy}
              className="ml-3 text-sm text-cyan-300"
              onClick={() => void mark(n.id)}
            >
              Mark read
            </button>
          )}
        </article>
      ))}
    </>
  );
}

export default function StaffLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const path = usePathname();
  const [access, setAccess] = useState<Access | null>(null);
  const [online, setOnline] = useState(true);
  const [count, setCount] = useState(0);
  const [revision, setRevision] = useState(0);
  const [panel, setPanel] = useState<"Search" | "Account notifications" | null>(
    null,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const c = new AbortController();
    let loading = false;
    async function update() {
      setOnline(navigator.onLine);
      if (loading || !navigator.onLine || document.hidden) return;
      loading = true;
      try {
        const id = await tekronFestId();
        const profile = await read(
          "staff/me/roles?festId=" + encodeURIComponent(id),
          c.signal,
        );
        if (c.signal.aborted) return;
        if (
          !profile.roles?.length &&
          !Object.values(profile.capabilities ?? {}).some(Boolean)
        )
          throw new Error();
        setAccess({ id, caps: profile.capabilities ?? {} });
        const inbox = await read("notifications/unread-count", c.signal).catch(
          () => null,
        );
        if (!c.signal.aborted) setCount(inbox?.unread_count ?? 0);
      } catch {
        if (!c.signal.aborted) setAccess(null);
      } finally {
        loading = false;
      }
    }
    const timer = setInterval(update, 60000);
    const first = setTimeout(update, 0);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      c.abort();
      clearInterval(timer);
      clearTimeout(first);
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [path, revision]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (access && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPanel("Search");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [access]);
  useEffect(() => {
    if (panel && access && !dialog.current?.open) dialog.current?.showModal();
    if (!access && dialog.current?.open) dialog.current.close();
  }, [panel, access]);

  const links = access ? destinations(access) : [];
  const style =
    "flex shrink-0 items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--tekron-text-secondary)] transition-colors hover:bg-white/[0.06] hover:text-white active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none";
  return (
    <div
      className={
        access
          ? "min-h-screen bg-[var(--tekron-canvas)] pb-20 text-[var(--tekron-text-primary)] lg:pb-0 lg:pl-56"
          : "min-h-screen bg-[var(--tekron-canvas)] text-[var(--tekron-text-primary)]"
      }
    >
      {access && (
        <nav
          aria-label="Staff tools"
          className="fixed inset-x-0 bottom-0 z-30 flex gap-1 overflow-auto border-t border-[var(--tekron-border)] bg-[var(--tekron-surface)]/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:inset-y-0 lg:right-auto lg:w-56 lg:flex-col lg:border-r lg:border-t-0 lg:p-3"
        >
          <Link
            href="/tekron/staff"
            className="mb-2 hidden flex-col rounded-xl px-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] lg:flex"
          >
            <span className="text-sm font-extrabold tracking-tight text-white">
              TEKRON <span className="text-[var(--tekron-accent)]">STAFF</span>
            </span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--tekron-text-muted)]">
              Operations Console
            </span>
          </Link>
          <button
            type="button"
            className={style + " w-auto text-left lg:w-full"}
            onClick={() => setPanel("Search")}
          >
            <span className="flex items-center gap-2">
              <Search className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
              <span>Search</span>
            </span>
            <kbd className="hidden rounded-md border border-[var(--tekron-border)] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-[var(--tekron-text-muted)] lg:inline">
              ⌘K
            </kbd>
          </button>
          <button
            type="button"
            className={style + " w-auto text-left lg:w-full"}
            onClick={() => setPanel("Account notifications")}
          >
            <span className="flex items-center gap-2">
              <Bell className="h-4 w-4 shrink-0 opacity-80" aria-hidden="true" />
              <span>Inbox</span>
            </span>
            {count > 0 && (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--tekron-accent)] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {count}
              </span>
            )}
          </button>
          <div className="my-1.5 hidden border-t border-[var(--tekron-border)] lg:block" />
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={path === l.href ? "page" : undefined}
              className={
                style +
                " aria-[current=page]:bg-[var(--tekron-accent-soft)] aria-[current=page]:text-[var(--tekron-accent-hover)]"
              }
            >
              {l.title}
            </Link>
          ))}
        </nav>
      )}
      {!online && (
        <p
          role="alert"
          className="sticky top-0 z-20 flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-950/90 p-2 text-center text-xs font-medium text-amber-200 backdrop-blur-md"
        >
          <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Offline · Live updates unavailable</span>
        </p>
      )}
      {children}
      <dialog
        ref={dialog}
        onClose={() => setPanel(null)}
        onClick={(e) => {
          if ((e.target as Element).closest("a")) dialog.current?.close();
        }}
        className="m-auto max-h-[80dvh] w-[min(92vw,36rem)] rounded-2xl border border-[var(--tekron-border-strong)] bg-[var(--tekron-surface)] p-5 text-[var(--tekron-text-primary)] shadow-[var(--tekron-shadow-card)] backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        <div className="mb-3 flex items-center justify-between border-b border-[var(--tekron-border)] pb-3">
          <h2 className="text-base font-bold tracking-tight text-white">{panel}</h2>
          <button
            type="button"
            aria-label="Close panel"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--tekron-border)] text-[var(--tekron-text-secondary)] transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
            onClick={() => dialog.current?.close()}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {access && panel === "Search" && <Finder access={access} />}
        {access && panel === "Account notifications" && (
          <Inbox refresh={() => setRevision((v) => v + 1)} />
        )}
      </dialog>
    </div>
  );
}
