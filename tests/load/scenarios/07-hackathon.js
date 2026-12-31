import http from 'k6/http';
import { check, sleep } from 'k6';
import { getBaseUrl, authHeaders, loadTestUsers } from '../lib/config.js';

// Use an SSH forward to a private rehearsal environment with synthetic records.
const origin = getBaseUrl();
if (!/^http:\/\/(127\.0\.0\.1|localhost):[0-9]+$/.test(origin) || __ENV.ISOLATED_STAGING !== 'true') {
  throw Error('Use an isolated local staging port and set ISOLATED_STAGING=true.');
}
const profile = __ENV.PROFILE || 'smoke';
if (!['smoke', 'peak'].includes(profile)) throw Error('Use smoke or peak.');
const peak = profile === 'peak';
if (peak && __ENV.ALLOW_HACKATHON_PEAK !== 'true') throw Error('Peak rehearsal needs ALLOW_HACKATHON_PEAK=true.');
const users = loadTestUsers();
const slug = 'nst-tekron-2027-agentic-ai';
const base = origin + '/v1/hackathons/' + slug;
const headers = { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' };
const max = peak ? 3750 : 4;
export const options = {
  maxRedirects: 0,
  stages: peak ? [
    {duration:'3m', target:3000}, {duration:'5m', target:3000},
    {duration:'30s',target:3750}, {duration:'2m',target:3750}, {duration:'1m',target:0},
  ] : [{duration:'5s',target:max},{duration:'20s',target:max},{duration:'5s',target:0}],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
    'http_req_duration{kind:hub}': ['p(95)<1500'],
    'http_req_duration{kind:public}': ['p(95)<800'],
  },
};

export function setup() {
  const ids = new Set();
  for (let i=0;i<max;i++){
    const user = users[i];
    if (!user || !user.userId || !user.accessToken || ids.has(user.userId)) throw Error('Provide distinct seeded users for every virtual participant.');
    ids.add(user.userId);
  }
  const result = http.get(base, {headers, timeout:'8s'});
  if (result.status !== 200 || result.json('edition.status') !== 'ACTIVE') throw Error('Publish a synthetic rehearsal edition first.');
  const codes = result.json('edition.campuses').map(c => c.code);
  if (!codes.includes('pune') || codes.length !== 4) throw Error('Rehearse all four campuses including Pune.');
}

export default function () {
  const user = users[__VU - 1];
  const hub = http.get(origin + '/v1/me/hackathons/' + slug, {
    headers:authHeaders(user.accessToken,headers), tags:{kind:'hub'}, timeout:'8s',
  });
  check(hub, { 'private team is present': r=>r.status===200 && r.json('hasTeam')===true && !r.headers['X-Nst-Cache'] });
  const publicData = http.get(base+'/problem-statements',{headers, tags:{kind:'public'}, timeout:'8s'});
  check(publicData, { 'public briefs available': r=> r.status===200 && Array.isArray(r.json('problemStatements')) });
  sleep(peak ? 55+Math.random()*10 : 3);
}
