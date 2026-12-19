-- ADL2000: beveilig de spelerskoppeling.
-- Voer dit script uit in Supabase SQL Editor nadat de Edge Function is toegevoegd.

-- Schakel de oude RPC uit voor browsergebruikers. De nieuwe Edge Function
-- controleert eerst het officiële ADL-speler-ID en roept daarna de serverfunctie aan.
DO $$
DECLARE
  target_function record;
BEGIN
  -- Werkt ook wanneer de bestaande claim_player-argumenten een ander
  -- teksttype gebruiken dan text (bijvoorbeeld varchar).
  FOR target_function IN
    SELECT p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'claim_player'
  LOOP
    EXECUTE format(
      'REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated',
      target_function.signature
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_player_validated(
  p_user_id uuid,
  p_player_id text,
  p_player_name text,
  p_team_name text,
  p_division text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Niet toegestaan.' USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL OR NULLIF(BTRIM(p_player_id), '') IS NULL THEN
    RAISE EXCEPTION 'Ongeldige spelerskoppeling.' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'E-mailadres is nog niet bevestigd.' USING ERRCODE = '42501';
  END IF;

  -- Idempotent bij opnieuw laden na een geslaagde koppeling.
  IF EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.role = 'player'
      AND p.player_id = p_player_id
  ) THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = p_user_id
      AND p.role = 'player'
      AND p.player_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Dit account kan niet aan een andere ADL-speler gekoppeld worden.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
  SET player_id = p_player_id,
      player_name = NULLIF(BTRIM(p_player_name), ''),
      team_name = NULLIF(BTRIM(p_team_name), ''),
      division = NULLIF(BTRIM(p_division), ''),
      updated_at = now()
  WHERE id = p_user_id
    AND role = 'player'
    AND player_id IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'De spelerskoppeling kon niet worden opgeslagen.' USING ERRCODE = 'P0001';
  END IF;
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'Deze ADL-speler is al aan een ander account gekoppeld.' USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_player_validated(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_player_validated(uuid, text, text, text, text) TO service_role;
