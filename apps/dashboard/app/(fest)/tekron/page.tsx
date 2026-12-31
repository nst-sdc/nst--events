import { tekronEmblem } from '@/components/tekron/shell/TekronBrand';
import TekronLanding from './TekronLanding';
import { loadPublicSection } from './loadPublicSection';

export const metadata = {
  title: { absolute: 'Tekron 3.0 — A Journey Through Time | Newton School of Technology' },
  alternates: { canonical: '/tekron' },
  icons: { icon: tekronEmblem },
};

export const revalidate = 30;

export default async function TekronHubPage() {
  const [fest, lineup, standings] = await Promise.all([
    loadPublicSection(''),
    loadPublicSection('/events'),
    loadPublicSection('/leaderboard/people'),
  ]);
  // Use one server timestamp for the rendered schedule and its first browser render.
  const snapshotTime = new Date().getTime();
  return (
    <TekronLanding
      initialFest={fest}
      initialEvents={lineup}
      initialStandings={standings}
      now={snapshotTime}
    />
  );
}
