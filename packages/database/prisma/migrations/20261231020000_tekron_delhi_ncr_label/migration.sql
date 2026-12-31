-- Keep the original code and event relationships for existing teams and shared links.
UPDATE public.hackathon_campuses AS campus
SET display_name = 'Delhi NCR', updated_at = now()
FROM public.hackathon_editions AS edition
WHERE edition.id = campus.edition_id
  AND edition.slug = 'nst-tekron-2027-agentic-ai'
  AND campus.code IN ('ru', 'rishihood', 'delhi')
  AND lower(btrim(campus.display_name)) IN ('ru', 'ru campus');
