import { tekronEmblem } from '@/components/tekron/shell/TekronBrand';
import type { Metadata } from 'next';
import Hackathon from './Hackathon';

const title = '12-hour Agentic AI Hackathon';
const description =
  'Form a team of 3–4 NST students in Delhi NCR, Pune, Bangalore or Hyderabad. Find the schedule and problem statements here once the Tekron 3.0 organisers publish them.';
const url =
  (process.env.NEXT_PUBLIC_APP_URL || 'https://events.nstsdc.org').replace(/\/$/, '') +
  '/tekron/hackathon';
const images = [
  {
    url: new URL('/tekron/agent-loop.webp', url).href,
    width: 1440,
    height: 1440,
    alt: 'NST × Tekron 3.0 · Agentic AI Hackathon',
  },
];
export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: url },
  icons: { icon: tekronEmblem },
  openGraph: { title, description, url, images, type: 'website' },
  twitter: { card: 'summary_large_image', title, description, images },
};
export default function Page() {
  return <Hackathon />;
}
