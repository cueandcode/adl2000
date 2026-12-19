ADL2000 – login, registratie en beheerscherm V2

Bestanden:
- index.html: login- en registratiepagina, beheerpagina en menu-item voor beheerders
- app.js: account-API, login, registratie, tijdelijke beheerweergave en navigatie
- style.css: vormgeving
- sw.js: service worker (cache v13)
- manifest.json, adllogo.png en adlicon.png: bestaande PWA-bestanden

Wat is aangepast in V2:
- Een beheerder krijgt op het beheerscherm een duidelijke knop “Naar ADL2000”.
- Het beheerscherm blijft daarna bereikbaar via Overige > Beheeraccounts.
- Bij het openen van de gewone app gebruikt de beheerder een eventueel eerder op dit toestel opgeslagen ADL-spelerprofiel.
- Is er nog geen lokaal profiel, dan kan de beheerder één speler kiezen als tijdelijk weergaveprofiel. Dit koppelt het beheerdersaccount NIET aan die ADL-speler.
- Gewone spelersaccounts zien het menu-item Beheeraccounts niet.
- De cacheversie is verhoogd zodat de lokale PWA de nieuwe bestanden ophaalt.

LET OP – alleen lokaal testen:
Deze V2 lost de navigatie voor de beheerder op. De overgangsregeling voor bestaande gebruikers is nog niet ingebouwd en getest. Push deze versie dus nog NIET naar de publieke GitHub Pages-site zolang de migratie van bestaande gebruikers niet is afgewerkt.

Lokaal testen:
1. Maak een kopie van je huidige lokale ADL2000-map.
2. Vervang index.html, app.js, style.css en sw.js door de bestanden uit dit pakket.
3. Laat manifest.json, adllogo.png en adlicon.png staan.
4. Open de lokale app en meld aan met het beheerdersaccount.
5. Klik op “Naar ADL2000”. Indien nodig kies je een tijdelijk weergaveprofiel.
6. Open Overige: daar staat “Beheeraccounts”. Open dat en gebruik “Naar ADL2000” om terug te keren.
