BEGIN;
CREATE TABLE IF NOT EXISTS public.starvell_premium_orders (
  order_id text PRIMARY KEY, offer_id text NOT NULL, buyer_id text NOT NULL,
  chat_id text NOT NULL, days integer NOT NULL CHECK (days BETWEEN 1 AND 365),
  opened_at timestamptz NOT NULL,
  stage text NOT NULL DEFAULT 'username' CHECK (stage IN ('username','confirm','granted','closed')),
  account_id uuid REFERENCES public.profiles(id),
  username text, cursor text, pending jsonb, applied_until timestamptz,
  changed_at timestamptz NOT NULL DEFAULT now(), version integer NOT NULL DEFAULT 0
);
ALTER TABLE public.starvell_premium_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.starvell_premium_orders FROM PUBLIC, anon, authenticated;
CREATE UNIQUE INDEX IF NOT EXISTS starvell_one_open_chat
  ON public.starvell_premium_orders(chat_id) WHERE stage IN ('username','confirm') OR pending IS NOT NULL;

CREATE OR REPLACE FUNCTION public.starvell_bot(action text, input jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.starvell_premium_orders;
  profile public.profiles;
  target uuid;
  message_id text := input->>'message_id';
  username_value text := input->>'username';
  reply text;
  expiry timestamptz;
BEGIN
  IF action = 'list' THEN
    RETURN coalesce((SELECT jsonb_agg(to_jsonb(row_data)) FROM (
      SELECT * FROM public.starvell_premium_orders
      WHERE stage IN ('username','confirm') OR pending IS NOT NULL ORDER BY changed_at
    ) row_data), '[]'::jsonb);
  END IF;

  IF action = 'seen' THEN
    RETURN coalesce((SELECT jsonb_agg(order_id) FROM public.starvell_premium_orders
      WHERE order_id IN (SELECT jsonb_array_elements_text(input->'ids'))),'[]'::jsonb);
  END IF;

  IF action = 'enroll' THEN
    INSERT INTO public.starvell_premium_orders(order_id, offer_id, buyer_id, chat_id, days, opened_at, pending)
    VALUES (input->>'order_id', input->>'offer_id', input->>'buyer_id', input->>'chat_id', (input->>'days')::integer,
      (input->>'opened_at')::timestamptz,
      jsonb_build_object('text',E'Спасибо за покупку!\nВведите ваш username в одной строке\n(пример: user123)', 'queued_at',now()))
    ON CONFLICT DO NOTHING
    RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  SELECT * INTO item FROM public.starvell_premium_orders WHERE order_id = input->>'order_id' FOR UPDATE;
  IF NOT FOUND OR item.version IS DISTINCT FROM (input->>'version')::integer THEN RETURN NULL; END IF;

  IF action = 'start_delivery' THEN
    IF item.pending IS NULL OR coalesce((item.pending->>'attempt_at')::timestamptz, '-infinity') > now() - interval '90 seconds' THEN RETURN NULL; END IF;
    UPDATE public.starvell_premium_orders
      SET pending=pending || jsonb_build_object('attempt_at',now()),version=version+1
      WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  IF action = 'delivered' THEN
    IF item.pending IS NULL OR message_id IS NULL THEN RETURN NULL; END IF;
    UPDATE public.starvell_premium_orders SET pending=NULL, cursor=message_id,
      version=version+1, changed_at=now() WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  IF action = 'close' THEN
    IF item.stage='granted' THEN RETURN to_jsonb(item); END IF;
    UPDATE public.starvell_premium_orders SET stage='closed', pending=NULL, version=version+1, changed_at=now()
      WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  IF item.pending IS NOT NULL OR item.stage NOT IN ('username','confirm') OR message_id IS NULL
    OR message_id = coalesce(item.cursor,'') OR input->>'buyer_id' IS DISTINCT FROM item.buyer_id THEN RETURN NULL; END IF;

  IF action = 'cursor' THEN
    UPDATE public.starvell_premium_orders SET cursor=message_id,version=version+1 WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  IF action = 'username' THEN
    IF username_value ~ '^[a-z0-9_]{3,20}$' THEN
      SELECT p.* INTO profile FROM public.profiles p WHERE p.username=username_value;
      IF NOT FOUND AND to_regclass('public.usernames') IS NOT NULL THEN
        SELECT u.user_id INTO target FROM public.usernames u WHERE u.username=username_value;
        IF target IS NOT NULL THEN SELECT p.* INTO profile FROM public.profiles p WHERE p.id=target; END IF;
      END IF;
    END IF;
    IF profile.id IS NOT NULL THEN
      reply := format(E'Найден пользователь "%s"\nВерно?\nUsername: %s\nПодписка на: %s дн.\n\nЕсли все правильно напишите !верно',
        replace(left(coalesce(nullif(profile.display_name,''),profile.username),100),E'\n',' '),profile.username,item.days);
    ELSE
      reply := 'Не найден пользователь с таким username.';
    END IF;
    UPDATE public.starvell_premium_orders
      SET account_id=profile.id, username=profile.username,
          stage=CASE WHEN profile.id IS NULL THEN 'username' ELSE 'confirm' END,
          cursor=message_id, pending=jsonb_build_object('text',reply,'queued_at',now(),'reply_to',message_id),
          changed_at=now(),version=version+1 WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  IF action = 'confirm' AND item.stage='confirm' AND item.account_id IS NOT NULL THEN
    PERFORM set_config('spokum.privileged','on',true);
    UPDATE public.profiles
      SET premium_until=greatest(now(),premium_until)+make_interval(hours => item.days * 24),
          premium_reason='Покупка на STARVELL',premium_granted_at=now()
      WHERE id=item.account_id AND username=item.username
      RETURNING premium_until INTO expiry;
    IF NOT FOUND THEN
      UPDATE public.starvell_premium_orders
        SET account_id=NULL,username=NULL,stage='username',cursor=message_id,
            pending=jsonb_build_object('text','Пользователь изменился. Введите username ещё раз.','queued_at',now(),'reply_to',message_id),
            changed_at=now(),version=version+1 WHERE order_id=item.order_id RETURNING * INTO item;
      RETURN to_jsonb(item);
    END IF;
    INSERT INTO public.audit(action,meta) VALUES ('starvell.premium.grant',
      jsonb_build_object('order_id',item.order_id,'user',item.account_id,'days',item.days,'reason','Покупка на STARVELL','until',expiry));
    UPDATE public.starvell_premium_orders
      SET stage='granted', cursor=message_id, applied_until=expiry,
          pending=jsonb_build_object('text',format('СпокУм Премиум начислен на %s дн. для @%s.',item.days,item.username),'queued_at',now(),'reply_to',message_id),
          changed_at=now(),version=version+1 WHERE order_id=item.order_id RETURNING * INTO item;
    RETURN to_jsonb(item);
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.starvell_bot(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.starvell_bot(text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
