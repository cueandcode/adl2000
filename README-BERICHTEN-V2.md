ADL2000 – Berichteninterface V2 (lokale testversie)

Wijzigingen t.o.v. V1:
- Berichtenpagina heeft bovenaan een knop Pushmeldingen.
- Pushmeldingen opent een apart instellingenscherm.
- Terugknop op Berichten keert rechtstreeks terug naar Home, niet naar Overige.
- Gebruiker kan voorkeuren kiezen voor privéberichten, teamgroepen, wedstrijdherinneringen en wedstrijdresultaten.
- Voorkeuren worden voorlopig lokaal in deze browser bewaard.
- Er kan browsertoestemming voor meldingen worden gevraagd. Dit activeert nog geen echte pushverzending.
- App-versie verhoogd naar 12 en service-worker-cache naar v16.

BELANGRIJK:
Dit is nog steeds een lokale UI-fase. Berichten, teamgroepen en automatische meldingen zijn nog niet verbonden met Supabase. Het toestemmingsscherm vraagt alleen browsertoestemming; echte webpush vereist later een push-subscription, server-side verzending en Supabase-configuratie.

Test:
1. Vervang index.html, app.js, style.css en sw.js in je lokale kopie.
2. Open via Live Server (localhost).
3. Ga naar Berichten.
4. Controleer bovenaan de knop Pushmeldingen en de knop Terug naar Home.
5. Open Pushmeldingen, wijzig de vier voorkeuren en heropen het scherm om te controleren of ze bewaard blijven.
6. Test de browsertoestemming alleen op een toestel waarop je meldingen wilt toestaan.

Nog aan te sluiten bij Supabase:
- Opslag voorkeuren per account en toestel.
- Push subscriptions met VAPID.
- Service-worker push- en notificationclick-handlers.
- Backendtaak voor berichten, herinneringen drie dagen vooraf en wedstrijduitslagen.
