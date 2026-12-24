import { beforeEach, describe, expect, it, vi } from 'vitest';
import { metadata } from '../app/(fest)/tekron/layout';
import { generateMetadata } from '../app/(fest)/tekron/[slug]/page';

describe('Tekron SEO metadata (Feature 10)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('defines Tekron layout title, description, Open Graph, and Twitter card without overriding robots', () => {
    expect(metadata.title).toEqual({
      default: 'Tekron 3.0 — Newton School of Technology | NST Events',
      template: '%s | Tekron 3.0 — NST Events',
    });
    expect(String(metadata.description)).toContain('Tekron 3.0');
    expect(metadata.openGraph?.title).toBe('Tekron 3.0 — Newton School of Technology | NST Events');
    expect(metadata.openGraph?.siteName).toBe('NST Events');
    expect(metadata.openGraph?.description).toBe(metadata.description);
    expect(String(metadata.openGraph?.url)).toMatch(/\/tekron$/);
    expect(metadata.twitter?.title).toBe('Tekron 3.0 — Newton School of Technology | NST Events');
    expect(metadata.robots).toBeUndefined();
  });

  it('generates event-specific metadata for published events and hides preview/missing events', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            preview: false,
            event: {
              title: 'Tekron Hackathon',
              slug: 'tekron-hackathon',
              description: '24-hour team hackathon at NST.',
              location_name: 'Innovation Lab',
            },
          }),
          { status: 200 }
        )
      )
    );

    const pub = await generateMetadata({ params: Promise.resolve({ slug: 'tekron-hackathon' }) });
    expect(pub.title).toBe('Tekron Hackathon');
    expect(pub.description).toBe('24-hour team hackathon at NST.');
    expect(String(pub.openGraph?.url)).toMatch(/\/tekron\/tekron-hackathon$/);
    expect(pub.twitter?.title).toBe('Tekron Hackathon | Tekron 3.0');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ preview: true, event: { title: 'Hidden' } }), { status: 200 }))
    );
    const hidden = await generateMetadata({ params: Promise.resolve({ slug: 'hidden' }) });
    expect(hidden.title).toBe('Event Not Found');
    expect(hidden.robots).toEqual({ index: false, follow: false });
  });
});

