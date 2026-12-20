-- ADL2000: naam+wachtwoord accounts zonder echt e-mailadres.
-- Voor speleraccounts wordt Supabase Auth een interne, niet-bezorgbare
-- email-identifier gebruikt. De publieke profielkolom email blijft NULL.
-- Bestaande beheerdersaccounts met een echt e-mailadres blijven ongewijzigd.

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_name_account boolean;
    v_display_name text;
    v_profile_email text;
BEGIN
    v_name_account := COALESCE(NEW.raw_user_meta_data ->> 'account_type', '') = 'player_name';
    v_display_name := COALESCE(
        NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'display_name'), ''),
        NULLIF(BTRIM(CONCAT_WS(' ', NEW.raw_user_meta_data ->> 'first_name', NEW.raw_user_meta_data ->> 'last_name')), ''),
        split_part(COALESCE(NEW.email, ''), '@', 1)
    );
    v_profile_email := CASE WHEN v_name_account THEN NULL ELSE NEW.email END;

    INSERT INTO public.profiles (id, display_name, email)
    VALUES (NEW.id, v_display_name, v_profile_email)
    ON CONFLICT (id) DO UPDATE
    SET display_name = COALESCE(NULLIF(EXCLUDED.display_name, ''), public.profiles.display_name),
        email = CASE WHEN v_name_account THEN NULL ELSE EXCLUDED.email END;

    RETURN NEW;
END;
$function$;

-- Keep the existing auth.users trigger attached to handle_new_user().
-- This function does not alter role/status defaults, approval rules, RLS or player claims.
