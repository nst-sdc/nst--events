// Read-only fixture for the guest browser journey. No database or providers.
import { createServer } from 'node:http';

const event = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Robotics Lab',
  slug: 'qa-robotics',
  start_time: '2027-01-29T05:30:00Z',
  end_time: '2027-01-29T08:30:00Z',
  registration_type: 'INDIVIDUAL',
  registration_state: 'OPEN',
  registration_count: 0,
  is_paid: false,
  price_paise: 0,
  location_name: 'QA Hall',
};
const routes = new Map([
  ['/v1/fests/tekron', { fest: { name: 'Tekron QA' } }],
  ['/v1/fests/tekron/events', { events: [event] }],
  ['/v1/fests/tekron/events/qa-robotics', { event }],
  ['/v1/fests/tekron/leaderboard/people', { people: [] }],
  [`/v1/tekron/events/${event.id}/live`, { registrationState: 'OPEN', seatsLeft: 10, paymentsMode: 'off' }],
]);
createServer((req, res) => {
  const data = req.method === 'GET' && routes.get(req.url);
  res.writeHead(data ? 200 : 404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data || {}));
}).listen(43872, '127.0.0.1');
