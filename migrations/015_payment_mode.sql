BEGIN;

ALTER TABLE public.orders
ADD COLUMN payment_mode text;

ALTER TABLE public.orders
ADD CONSTRAINT orders_payment_mode_check
CHECK (
    payment_mode IN (
        'test',
        'live',
        'dev'
    )
);

COMMIT;