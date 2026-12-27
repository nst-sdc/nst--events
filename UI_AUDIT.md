## Tekron UI/UX Audit Report — 2026-12-27

Scope: **48 TSX files** across `apps/dashboard/app/(fest)/tekron/**`, `apps/dashboard/app/(fest)/verify/[id]/page.tsx`, and `apps/dashboard/components/tekron/**` on branch `tekron` (`b97ed56`).

### Score: 5.4 / 10

| Category           | Score | Notes |
|--------------------|------:|-------|
| Visual Hierarchy   | 6 / 10 | Hero and staff overview cards exist, but **17/17** staff pages nest their own `min-h-screen` wrapper and repeat `← Back to Staff Portal` headers inside `staff/layout.tsx`. Nine competing `max-w-*` widths fragment rhythm. |
| Typography         | 6 / 10 | **80** arbitrary `text-[Npx]` micro-sizes instead of scale tokens; headings lack consistent `tracking-tight` / `leading-tight` hierarchy across participant vs staff pages. |
| Depth & Layering   | 4 / 10 | Severe palette split: **34** `zinc-*` files vs **13** `slate-*` files (**1** mixes both), **77** hardcoded hex classes (`#05070c`, `#07090f`, `#0b0f19`, `#060b16`, `#0b1222`), and split accents (`blue` 349× vs `cyan` 76×, `red` 173× vs `rose` 67×). Cards are mostly flat `border-zinc-800` boxes without layered elevation or ambient surface separation. |
| Interactive States | 4 / 10 | Only **10** `focus-visible:` utilities across 48 files (**0** `focus:ring`). **26** `<button>` elements omit explicit `type`. Navigation drawer uses raw Unicode glyphs (`✕` / `☰`) instead of icons. |
| Responsiveness     | 6 / 10 | Generally solid grids, but `app/(fest)/tekron/page.tsx` renders a `<table>` without an `overflow-x-auto` container, risking horizontal overflow on small viewports. Staff sidebar (`w-48`) feels cramped with un-iconified text links. |
| Accessibility      | 5 / 10 | Good `aria-label` adoption (**98**), but **7 of 12** `fixed inset-0` modals (`head`, `incidents`, `shifts`, `src`, `tasks`, `OnboardingModal`, `TicketQRModal`) lack `role="dialog"`. Staff layout Search/Inbox/Close buttons lack `type="button"` and `focus-visible` outlines. |
| Motion             | 5 / 10 | Only **7** files use `animate-pulse` skeletons while **10+** views render raw `"Loading…"` text causing layout shift. **12** files use `transition*` without `motion-reduce:` guards. |

### Top 5 Highest-ROI Improvements (Before / After)

1. **[Depth & Layering] Unify Tekron surfaces & accent tokens in `globals.css`**
   - *Before:* Hardcoded hex backgrounds split across participant (`bg-[#05070c]`, `bg-[#0b0f19]`, `zinc-*`, `blue-*`) and staff (`bg-[#060b16]`, `bg-[#0b1222]`, `slate-*`, `cyan-*`).
   - *After:*
   ```css
   :root, .dark {
     --tekron-canvas: #070B14;
     --tekron-surface: #0E1422;
     --tekron-surface-raised: #141C2E;
     --tekron-border: rgba(255, 255, 255, 0.08);
     --tekron-accent: #3B82F6;
   }
   ```
   ```tsx
   <div className="bg-[var(--tekron-surface)] border border-[var(--tekron-border)] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.4),0_12px_32px_-12px_rgba(0,0,0,0.5)]">
   ```

2. **[Interactive States & Accessibility] Redesign `TekronNavbar` & `staff/layout.tsx` shell**
   - *Before:* Raw Unicode `✕`/`☰` buttons, un-iconified `w-48` staff sidebar, `<button>` missing `type="button"`, no `focus-visible` rings, plain `<b>{count}</b>` badge, raw `bg-amber-200` offline bar.
   - *After:*
   ```tsx
   <button
     type="button"
     onClick={() => setPanel("Search")}
     className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-[var(--tekron-text-secondary)] transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
   >
     <span className="flex items-center gap-2.5"><Search className="h-4 w-4" /> Search</span>
     <kbd className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">⌘K</kbd>
   </button>
   ```

3. **[Visual Hierarchy & Responsiveness] Elevate Tekron Hub Hero & wrap leaderboard `<table>` in `overflow-x-auto`**
   - *Before:* Flat text hero on `#05070c` with a raw `border-b` and an unwrapped `<table>` for the top-5 leaderboard.
   - *After:* Midnight-navy hero card (`from-[#080D1A] via-[#0E162B] to-[#132042]`) with subtle electric-blue ambient glow, crisp KPI pills, `focus-visible` CTA states, `motion-reduce` transitions, and `<div className="overflow-x-auto rounded-2xl border border-white/8">`.

4. **[Accessibility] Add `role="dialog"` + `aria-modal="true"` + Escape close to all 7 custom modals**
   - Files: `staff/head/page.tsx`, `staff/incidents/page.tsx`, `staff/shifts/page.tsx`, `staff/src/page.tsx`, `staff/tasks/page.tsx`, `components/tekron/OnboardingModal.tsx`, `components/tekron/TicketQRModal.tsx`.
   - *Before:* `<div className="fixed inset-0 z-50 ...">`
   - *After:* `<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 ... backdrop-blur-sm">`

5. **[Motion & Perceived Performance] Replace raw `"Loading…"` strings with geometry-matched skeletons**
   - Files: `leaderboards/page.tsx`, `staff/audit/page.tsx`, `staff/page.tsx`, `staff/refunds/page.tsx`, `staff/results/page.tsx`, `EventStaffManager.tsx`, `FestCMSManager.tsx`, `OnboardingModal.tsx`, `PublishedEventResults.tsx`, `TicketQRModal.tsx`.
   - *Before:* `<p className="text-sm text-zinc-400">Loading leaderboards…</p>`
   - *After:* `<div className="h-16 animate-pulse rounded-xl bg-white/5 motion-reduce:animate-none" />`
