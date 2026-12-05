BEGIN;

ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS text_style text;

CREATE OR REPLACE FUNCTION public.check_premium_message() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  message_length integer := char_length(coalesce(NEW.body, ''));
BEGIN
  IF NEW.text_style IS NOT NULL AND (
    NEW.kind IS DISTINCT FROM 'text'
    OR NEW.text_style NOT IN ('aurora', 'sunset', 'opal', 'bold', 'mono')
  ) THEN
    RAISE EXCEPTION 'Неизвестный стиль сообщения' USING ERRCODE = '22023';
  END IF;

  IF NEW.kind = 'text' AND message_length > 5000 THEN
    RAISE EXCEPTION 'В сообщении может быть до 5000 символов' USING ERRCODE = '22023';
  END IF;

  IF NEW.kind = 'text' AND (NEW.text_style IS NOT NULL OR message_length > 4000)
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = NEW.author_id AND premium_until > statement_timestamp()
    )
  THEN
    IF NEW.text_style IS NOT NULL THEN
      RAISE EXCEPTION 'Стили сообщений доступны с активной подпиской Premium' USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'С активной подпиской Premium можно отправлять сообщения длиннее 4000 символов'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_premium_message() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS check_premium_message_insert ON public.messages;
CREATE TRIGGER check_premium_message_insert
  BEFORE INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.check_premium_message();

NOTIFY pgrst, 'reload schema';
COMMIT;
