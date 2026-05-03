-- Chain menu items (MenuStat 2022 cleaned data)
CREATE TABLE public.chain_menu_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'menustat_2022',
  source_year int NOT NULL DEFAULT 2022,
  restaurant_name_normalized text NOT NULL,
  item_name_normalized text NOT NULL,
  item_name_display text,
  category text,
  calories numeric,
  protein_g numeric,
  carbs_g numeric,
  fat_g numeric,
  sodium_mg numeric,
  fiber_g numeric,
  sugar_g numeric,
  raw jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_chain_menu_items_restaurant
  ON public.chain_menu_items (restaurant_name_normalized);

CREATE INDEX idx_chain_menu_items_restaurant_item
  ON public.chain_menu_items (restaurant_name_normalized, item_name_normalized);

-- Chain name aliases (Google Places display name -> canonical chain key)
CREATE TABLE public.chain_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chain_name_normalized text NOT NULL,
  alias_normalized text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_chain_aliases_alias
  ON public.chain_aliases (alias_normalized);

-- Enable RLS
ALTER TABLE public.chain_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chain_aliases ENABLE ROW LEVEL SECURITY;

-- Read access for any authenticated user (reference data used by fetch-menu)
CREATE POLICY "Authenticated can read chain menu items"
  ON public.chain_menu_items
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Authenticated can read chain aliases"
  ON public.chain_aliases
  FOR SELECT
  TO authenticated
  USING (true);

-- No INSERT/UPDATE/DELETE policies: only service role (which bypasses RLS) can write.
