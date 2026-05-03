-- 1. profiles: display_name already exists, no change needed.

-- 2. health_profiles: convert primary_goal to text[], add assistant_persona, taste_profile
ALTER TABLE public.health_profiles
  ADD COLUMN IF NOT EXISTS assistant_persona text,
  ADD COLUMN IF NOT EXISTS taste_profile text[] DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS primary_goals text[] DEFAULT '{}'::text[];

-- Backfill primary_goals from old primary_goal so existing rows aren't lost
UPDATE public.health_profiles
SET primary_goals = ARRAY[primary_goal]
WHERE primary_goal IS NOT NULL
  AND (primary_goals IS NULL OR array_length(primary_goals, 1) IS NULL);

-- 3. saved_restaurants: add lat/lng and logo_url
ALTER TABLE public.saved_restaurants
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision,
  ADD COLUMN IF NOT EXISTS logo_url text;

-- 4. restaurant_cache: shared cache for Firecrawl-derived enrichment
CREATE TABLE IF NOT EXISTS public.restaurant_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id text UNIQUE NOT NULL,
  restaurant_name text,
  logo_url text,
  popular_dishes jsonb DEFAULT '[]'::jsonb,
  review_quotes jsonb DEFAULT '[]'::jsonb,
  menu_snapshot jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.restaurant_cache ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone authenticated can read restaurant cache" ON public.restaurant_cache;
CREATE POLICY "Anyone authenticated can read restaurant cache"
ON public.restaurant_cache
FOR SELECT
TO authenticated
USING (true);

-- No insert/update/delete policies for client → only service role (edge functions) can write.

CREATE INDEX IF NOT EXISTS idx_restaurant_cache_place_id ON public.restaurant_cache(place_id);
CREATE INDEX IF NOT EXISTS idx_saved_restaurants_user_created ON public.saved_restaurants(user_id, created_at DESC);