BEGIN;

ALTER TABLE public.starvell_premium_orders
  ADD COLUMN IF NOT EXISTS completion_pending boolean NOT NULL DEFAULT false;

DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.starvell_bot(text,jsonb)'::regprocedure);
  list_condition constant text := $old$WHERE stage IN ('username','confirm') OR pending IS NOT NULL ORDER BY changed_at$old$;
  delivered_update constant text := 'SET pending=NULL, cursor=message_id,';
  close_action constant text := $old$  IF action = 'close' THEN$old$;
BEGIN
  IF position($marker$IF action = 'finish_completion' THEN$marker$ IN definition) > 0 THEN
    RETURN;
  END IF;
  IF position(list_condition IN definition) = 0 OR position(delivered_update IN definition) = 0
      OR position(close_action IN definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected Starvell bot function definition';
  END IF;

  definition := replace(definition, list_condition,
    $new$WHERE stage IN ('username','confirm') OR pending IS NOT NULL OR completion_pending
      ORDER BY changed_at$new$);
  definition := replace(definition, delivered_update,
    $new$SET pending=NULL, cursor=message_id, completion_pending=(item.stage='granted'),$new$);
  definition := replace(definition, close_action, $new$  IF action = 'finish_completion' THEN
    IF item.stage <> 'granted' OR item.pending IS NOT NULL OR NOT item.completion_pending THEN
      RETURN NULL;
    END IF;
    UPDATE public.starvell_premium_orders SET completion_pending=false, version=version+1, changed_at=now()
      WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  IF action = 'close' THEN$new$);
  EXECUTE definition;
END
$migration$;

COMMIT;
