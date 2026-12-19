-- ADL2000 Supabase migration 01
-- E-mail opslaan in het openbare profiel zodat de beheerder
-- het e-mailadres bij een registratie kan zien.

ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS email TEXT;

-- Bestaande profielen aanvullen vanuit Supabase Auth.
UPDATE public.profiles AS p
SET email = u.email
FROM auth.users AS u
WHERE p.id = u.id
  AND (p.email IS NULL OR p.email = '');

-- Nieuwe registraties automatisch met e-mailadres en zichtbare
-- gebruikersnaam in public.profiles opnemen.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.profiles (id, display_name, email)
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(trim(NEW.raw_user_meta_data ->> 'display_name'), ''),
            split_part(COALESCE(NEW.email, ''), '@', 1)
        ),
        NEW.email
    )
    ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

    RETURN NEW;
END;
$$;

-- De bestaande trigger on_auth_user_created blijft aan deze functie gekoppeld.
