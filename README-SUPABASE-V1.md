# ADL2000 Supabase V1 – lokale testversie

## Inhoud
- Bestaande ADL2000-app behouden (standen, kalender, speeldag, KVA, TSP, records).
- Login via e-mailadres en wachtwoord met Supabase Auth.
- E-mailadres is verplicht bij registratie.
- Gebruikersnaam blijft de zichtbare naam in ADL2000.
- Spelerskeuze wordt bij registratie als Auth-metadata opgeslagen en na bevestiging gekoppeld via `claim_player`.
- Registraties blijven `pending` tot beheerder ze goedkeurt.
- Beheerdersaccount blijft losgekoppeld van een ADL-speler.
- Toestelregistratie via de Supabase-functie `register_current_device`.
- Privégesprekken via `create_direct_conversation`.
- Teamgroepen komen via de bestaande profieltrigger na goedkeuring.
- Berichten worden opgeslagen in Supabase en via Supabase Realtime bijgewerkt.
- Meldingsvoorkeuren worden in Supabase opgeslagen.

## Belangrijk vóór je de app test
1. Open Supabase → SQL Editor → New query.
2. Voer `supabase-migration-01-email.sql` volledig uit.
3. Controleer in Authentication → URL Configuration dat de Site URL en Redirect URLs je lokale testadres toelaten. Voeg voor Live Server bijvoorbeeld `http://127.0.0.1:5500/**` en `http://localhost:5500/**` toe als dat het adres is dat je gebruikt.
4. Controleer ook dat je lokale Live Server-adres onder Authentication → URL Configuration bij de Redirect URLs staat; dit adres wordt gebruikt voor e-mailbevestiging én wachtwoordherstel.
5. Laat e-mailbevestiging ingeschakeld. De gebruiker moet eerst zijn e-mailadres bevestigen; de gekozen ADL-speler staat in Auth-metadata en wordt na de eerste bevestigde login automatisch gekoppeld.
6. Vervang lokaal de bestanden `index.html`, `app.js`, `style.css` en `sw.js` door deze versie.
7. Start Live Server en test eerst de beheerderslogin.

## Supabase-configuratie in app.js
- Project URL: `https://thmakwipijcekntuhjwu.supabase.co`
- Publishable key: de opgegeven `sb_publishable_...`-key.
- Er staat geen Secret key of service-role key in de frontend.

## Huidige afbakening
- Push: de app vraagt browsertoestemming en slaat meldingsvoorkeuren op. VAPID-registratie en daadwerkelijke pushbezorging zijn nog niet aangesloten.
- Automatische wedstrijdherinneringen en resultaatberichten: tabellen zijn aanwezig, maar synchronisatie met de ADL-kalender/uitslagen en geplande Edge Functions moeten nog worden gebouwd.
- Speler-ID: de app toont alleen spelers uit de officiële Cloudflare Worker-lijst en de database blokkeert dubbele claims. Een aanvullende server-side validatie tegen die Worker-bron via een Edge Function wordt nog aanbevolen vóór publieke lancering.
- De teamgroep wordt aangemaakt wanneer een profielstatus op `approved` wordt gezet. De bestaande SQL-trigger vult de goedgekeurde spelers uit hetzelfde team aan.
- Deze build blijft lokaal. Niet naar GitHub pushen vóór verdere tests.
