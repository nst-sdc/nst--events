import { useState, useCallback } from 'react';
import { API_BASE_URL } from '../lib/api';

export interface SlugValidationState {
  status: 'idle' | 'validating' | 'available' | 'unavailable';
  reason?: string;
  suggestedSlug?: string;
  normalizedSlug?: string;
}

export function slugifyEventTitle(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function useSlugValidation(eventId?: string) {
  const [slugValidation, setSlugValidation] = useState<SlugValidationState>({ status: 'idle' });

  const validateSlugLive = useCallback(
    async (slugCandidate: string) => {
      if (!slugCandidate || slugCandidate.length < 3) {
        setSlugValidation({ status: 'idle' });
        return;
      }
      setSlugValidation({ status: 'validating' });
      try {
        const query = eventId
          ? `slug=${encodeURIComponent(slugCandidate)}&event_id=${eventId}`
          : `slug=${encodeURIComponent(slugCandidate)}`;
        const res = await fetch(`${API_BASE_URL}/v1/events/validate-slug?${query}`);
        if (res.ok) {
          const data = await res.json();
          if (data.available) {
            setSlugValidation({ status: 'available', normalizedSlug: data.normalized_slug });
          } else {
            setSlugValidation({
              status: 'unavailable',
              reason: data.reason,
              suggestedSlug: data.suggested_slug,
              normalizedSlug: data.normalized_slug,
            });
          }
        }
      } catch {
        setSlugValidation({ status: 'idle' });
      }
    },
    [eventId]
  );

  return { slugValidation, setSlugValidation, validateSlugLive };
}

