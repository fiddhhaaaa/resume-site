BEGIN;

ALTER TABLE public.orders
ADD COLUMN IF NOT EXISTS provider_order_id text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_provider_order_id_idx
ON public.orders (provider, provider_order_id)
WHERE provider_order_id IS NOT NULL;

COMMIT;