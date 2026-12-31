import { getServerApiBase } from '../../../lib/api';
import {
  publicHeaders,
  publicPath,
  readPublicSection,
  type PublicSections,
} from './publicSections';

export async function loadPublicSection<K extends keyof PublicSections>(path: K) {
  const url = getServerApiBase().replace(/\/+$/, '') + publicPath + path;
  for (let attempt = 0; attempt < 2; attempt++) {
    let response: Response | undefined;
    try {
      response = await fetch(url, {
        headers: publicHeaders,
        signal: AbortSignal.timeout(4000),
        next: { revalidate: 30 },
      });
      return await readPublicSection(path, response);
    } catch (error) {
      if (attempt === 0 && (!response || response.status >= 500)) continue;
      // Don't put internal hostnames, headers or response bodies in public logs.
      console.warn('Tekron public section unavailable', {
        path: publicPath + path,
        status: response?.status,
        reason: error instanceof Error ? error.name : 'unknown',
      });
    }
    break;
  }
  return null;
}
