# ADL2000 – beveiligde officiële spelerskoppeling

Deze lokale versie vervangt de rechtstreekse browser-RPC `claim_player` door de Supabase Edge Function `claim-player`. De functie verifieert de ingelogde gebruiker, haalt de speler opnieuw op via de officiële ADL2000 Worker en schrijft alleen die officiële gegevens weg. De service-role key wordt uitsluitend in de Edge Function gebruikt en staat niet in de frontend.

## Installatievolgorde

1. Voeg in Supabase Dashboard een Edge Function toe met naam `claim-player`. Plak de inhoud van `supabase/functions/claim-player/index.ts` en deploy. De standaard Supabase secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` en `SUPABASE_SERVICE_ROLE_KEY` moeten beschikbaar zijn voor de functie. Voeg geen service-role key toe aan `app.js`.
2. Open SQL Editor en voer `supabase/migrations/202612190001_secure_player_claim.sql` uit. Dit trekt de oude browser-RPC in en maakt de service-role-only functie.
3. Vervang lokaal `app.js` en `sw.js` door de versies in deze ZIP. Laat overige bestanden staan.
4. Open de lokale app. Bestaande accounts en bestaande spelerskoppelingen blijven behouden.

## Belangrijk
- Dit pakket is lokaal; niets is gepubliceerd naar GitHub of de huidige website.
- De Edge Function en SQL-migratie moeten allebei geïnstalleerd zijn voordat een nieuwe registratie met spelerskoppeling kan slagen.
- Adminaccounts worden niet aan ADL-spelers gekoppeld en worden niet door deze flow gewijzigd.
- De Edge Function accepteert alleen een speler-ID; naam, ploeg en afdeling worden opgehaald uit de officiële ADL2000 Worker.
- De database controleert daarnaast dat het e-mailadres bevestigd is, dat het account een spelersrol heeft en dat de speler niet al geclaimd is.
