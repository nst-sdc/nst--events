import { loadPublicSection } from '../loadPublicSection';
import ScheduleContent from './ScheduleContent';

export default async function TekronSchedulePage() {
  const [fest, lineup] = await Promise.all([loadPublicSection(''), loadPublicSection('/events')]);
  return <ScheduleContent initialFest={fest} initialEvents={lineup} />;
}
