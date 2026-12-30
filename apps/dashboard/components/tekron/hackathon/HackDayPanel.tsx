import { Play, Sparkles, Utensils } from 'lucide-react';
import { nextCampusPhase, PHASES, type MealSlot, type CampusOverview } from './commandTypes';
type Twist = { title: string; body: string; releaseAt: string };
type Meal = { code: string; label: string; opensAt: string; closesAt: string };

type Props = {
  canControlTimer: boolean;
  canManageEdition: boolean;
  canManageMeals: boolean;
  activeCampus: CampusOverview | null;
  setPhase: (phase: string) => void;
  twist: Twist;
  setTwist: (value: Twist) => void;
  saveTwist: () => Promise<void>;
  meals: MealSlot[];
  mealForm: Meal;
  setMealForm: (value: Meal) => void;
  createMealSlot: () => Promise<void>;
};
export function HackDayPanel({
  canControlTimer,
  canManageEdition,
  canManageMeals,
  activeCampus,
  setPhase,
  twist,
  setTwist,
  saveTwist,
  meals,
  mealForm,
  setMealForm,
  createMealSlot,
}: Props) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {canControlTimer && (
        <section className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
            <Play className="h-4 w-4 text-indigo-400" /> Phase Controller —{' '}
            {activeCampus?.displayName}
          </h2>
          <p className="text-xs text-indigo-200">
            Next ·{' '}
            {nextCampusPhase(activeCampus?.currentPhase ?? '')?.replaceAll('_', ' ') ??
              'No further phases'}
            . The final upload shares the build deadline.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PHASES.map((p) => (
              <button
                key={p}
                disabled={nextCampusPhase(activeCampus?.currentPhase ?? '') !== p}
                type="button"
                onClick={() => void setPhase(p)}
                className={`rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition ${activeCampus?.currentPhase === p ? 'border-indigo-400 bg-indigo-600 text-white' : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-white'}`}
              >
                {p.replaceAll('_', ' ')}
              </button>
            ))}
          </div>
        </section>
      )}

      {canManageEdition && (
        <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-300">
            <Sparkles className="h-4 w-4" /> Campus Hack-Day Twist
          </h2>
          <input
            value={twist.title}
            onChange={(e) => setTwist({ ...twist, title: e.target.value })}
            placeholder="Twist title"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <textarea
            rows={3}
            value={twist.body}
            onChange={(e) => setTwist({ ...twist, body: e.target.value })}
            placeholder="Hidden until release time & check-in…"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <input
            type="datetime-local"
            aria-label="Twist release time in IST"
            value={twist.releaseAt}
            onChange={(e) => setTwist({ ...twist, releaseAt: e.target.value })}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <button
            type="button"
            onClick={() => void saveTwist()}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500"
          >
            Save Twist
          </button>
        </section>
      )}

      <section className="space-y-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 lg:col-span-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Utensils className="h-4 w-4 text-emerald-400" /> Meal Slots — {activeCampus?.displayName}
        </h2>
        <div className="grid gap-3 sm:grid-cols-4">
          {meals.map((m) => (
            <div key={m.id} className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-xs font-semibold text-white">{m.label}</p>
              <p className="mt-1 font-mono text-lg font-bold text-emerald-300">
                {m.claimed} <span className="text-[11px] font-normal text-zinc-500">claimed</span>
              </p>
            </div>
          ))}
        </div>
        {canManageMeals && (
          <div className="flex flex-wrap gap-2 pt-2">
            <input
              aria-label="Meal code"
              value={mealForm.code}
              onChange={(e) => setMealForm({ ...mealForm, code: e.target.value })}
              placeholder="code (e.g., lunch)"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 font-mono text-xs"
            />
            <input
              aria-label="Meal label"
              value={mealForm.label}
              onChange={(e) => setMealForm({ ...mealForm, label: e.target.value })}
              placeholder="Label (e.g., Lunch 1:00 PM)"
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs"
            />
            {(['opensAt', 'closesAt'] as const).map((k) => (
              <label className="text-xs" key={k}>
                {k === 'opensAt' ? 'Opens' : 'Closes'} (IST)
                <input
                  className="block rounded bg-zinc-950 p-2"
                  type="datetime-local"
                  value={mealForm[k]}
                  onChange={(e) => setMealForm({ ...mealForm, [k]: e.target.value })}
                />
              </label>
            ))}
            <button
              type="button"
              disabled={!mealForm.opensAt || mealForm.opensAt >= mealForm.closesAt}
              onClick={() => void createMealSlot()}
              className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              Add Slot
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
