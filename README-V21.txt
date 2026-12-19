ADL2000 V21 – Pushmeldingen voor privéberichten en teamgesprekken

Wat is aangepast:
- Na het opslaan van een bericht roept de app de Edge Function send-message-push aan.
- De app maakt vooraf een uniek bericht-ID aan, zodat de server exact het betreffende bericht kan controleren.
- De Edge Function controleert de ingelogde afzender, het bericht, het gesprek en de leden van het gesprek.
- Alleen andere, goedgekeurde gesprekspartners ontvangen meldingen.
- De persoonlijke voorkeur private_messages of team_messages wordt gerespecteerd.
- Pushabonnementen die verlopen zijn, worden gedeactiveerd.
- De inhoud van het chatbericht wordt niet op het vergrendelscherm getoond; de melding vermeldt alleen wie een bericht stuurde.
- De update-pop-up is bijgewerkt naar V21.
- Service-worker-cache verhoogd naar adl2000-v26.

BELANGRIJK: Eerst de Edge Function publiceren, daarna de lokale appbestanden vervangen.

STAP 1 – Edge Function aanmaken
1. Open Supabase > Edge Functions.
2. Kies Deploy a new function > Via Editor.
3. Naam: send-message-push.
4. Open het aparte bestand send-message-push-code.txt.
5. Vervang de volledige inhoud van index.ts door de inhoud van dat TXT-bestand.
6. Laat Verify JWT ingeschakeld.
7. Deploy de functie.

De functie gebruikt de bestaande secrets:
- VAPID_PUBLIC_KEY
- VAPID_PRIVATE_KEY
- VAPID_SUBJECT
Er zijn geen nieuwe SQL-aanpassingen of secrets nodig.

STAP 2 – Lokale appbestanden vervangen
1. Maak een reservekopie van je huidige index.html, app.js en sw.js.
2. Vervang deze bestanden door de versies in deze ZIP.
3. Open de app via dezelfde Live Server-URL.
4. De V21-update-pop-up verschijnt één keer.

Werking
Na een nieuw privé- of teambericht roept de app de functie aan. De Edge Function gebruikt de bestaande Supabase push_subscriptions en notification_preferences. De testfunctie send-push-test blijft behouden.

Beperkingen van deze eerste versie
- Dit is een pushmelding op het moment dat de verzender in de app een bericht verstuurt. Berichten die rechtstreeks buiten deze app in de database worden ingevoerd, starten deze functie niet.
- Als de pushaanroep faalt, blijft het chatbericht gewoon verzonden; de fout verschijnt in de browserconsole.
- Er wordt niets naar GitHub of de publieke ADL2000-website gepubliceerd.
- De volledige werking moet nog getest worden met twee afzonderlijke goedgekeurde accounts en minstens één toestel per ontvanger.
