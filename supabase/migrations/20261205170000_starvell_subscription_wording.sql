BEGIN;

DO $update$
DECLARE
  old_text constant text := 'СпокУм Премиум начислен на %s дн. для @%s.';
  new_text constant text := 'Подписка начислена на %s дн. для @%s.';
  definition text := pg_get_functiondef('public.starvell_bot(text,jsonb)'::regprocedure);
BEGIN
  IF position(old_text IN definition) > 0 THEN
    EXECUTE replace(definition, old_text, new_text);
  ELSIF position(new_text IN definition) = 0 THEN
    RAISE EXCEPTION 'Starvell confirmation text not found';
  END IF;
END
$update$;

UPDATE public.starvell_premium_orders
SET pending = jsonb_set(
      pending, '{text}',
      to_jsonb(replace(pending->>'text', 'СпокУм Премиум начислен', 'Подписка начислена'))
    ),
    version = version + 1
WHERE stage = 'granted'
  AND pending->>'text' LIKE 'СпокУм Премиум начислен%'
  AND pending->>'attempt_at' IS NULL;

COMMIT;
