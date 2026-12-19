ADL2000 – Berichteninterface V1 (lokale testversie)

Inhoud:
- Berichten-item toegevoegd onder Overige.
- Inbox met filters Alles / Persoonlijk / Teamgroepen.
- Voorbeeldgesprek voor persoonlijke berichten.
- Voorbeeldteamgroep met voorbeelden van automatische wedstrijdherinnering en uitslagbericht.
- Gesprekscherm met berichtenbubbels en invoerveld.
- Nieuw gesprek-paneel voorbereid.
- Service worker-cache verhoogd naar v15; app-versie naar 11.

BELANGRIJK:
Dit is de front-end-/UI-fase. De getoonde gesprekken zijn voorbeeldgegevens in het geheugen van de browser.
Berichten worden op dit moment NIET echt naar andere gebruikers verzonden en worden niet opgeslagen in Supabase of Cloudflare.
De contactlijst en groepsleden worden pas geladen zodra Supabase is ingericht.

Lokale test:
1. Maak een kopie van je ADL2000-map.
2. Vervang index.html, app.js, style.css en sw.js door de bestanden uit dit pakket.
3. Laat manifest.json, adllogo.png en adlicon.png staan.
4. Open lokaal via Live Server en meld aan.
5. Ga naar Overige > Berichten.
6. Open de voorbeeldgesprekken, filter op Persoonlijk/Teamgroepen en verstuur een testbericht.
7. Het testbericht blijft alleen in het huidige browsertabblad bestaan.

Nog aan te sluiten bij de Supabase-fase:
- Auth en accountgoedkeuring naar Supabase Auth/Postgres verplaatsen.
- Directe conversaties en lidmaatschappen opslaan.
- Automatische teamgroepen per team samenstellen.
- Berichtopslag en Realtime subscriptions.
- Matchherinneringen 3 dagen vooraf en resultaatberichten via geplande backendfunctie.
- RLS-beveiligingsregels zodat gebruikers alleen eigen gesprekken en berichten kunnen lezen/schrijven.
