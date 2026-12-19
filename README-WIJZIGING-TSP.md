ADL2000 – Wijziging TSP als native app-scherm

Wat is aangepast:
- De TSP-iframe is verwijderd.
- De app haalt de gegevens als JSON op via ?type=wijziging-tsp.
- Zoekfunctie op speler, ploeg, opmerking, statuut en ADL-ID.
- Filter op afdeling A-E.
- Oude en nieuwe TSP in duidelijke kaarten met stijgings-/dalingskleur.
- Datum, afdeling, ploeg, statuut en opmerking worden zichtbaar getoond.
- Klik op een speler om diens ADL-profiel/statistieken te openen.
- Service worker cacheversie verhoogd naar v18.

BELANGRIJK:
1. Publiceer eerst adl2000-worker-met-accounts-v6-tsp-json.js naar dezelfde Cloudflare Worker.
2. Test daarna de Worker-route: https://adl2000-api.nicolasmintjens.workers.dev/?type=wijziging-tsp&seizoen_id=9
   Verwacht: JSON met aantal en wijzigingen.
3. Plaats daarna de bestanden uit deze ZIP in de lokale ADL2000 testmap.
4. Nog niet naar GitHub pushen tot de rest van de app getest is.

De Worker-route gebruikt dezelfde officiële ADL PHP-endpoint en POST-parameter als de meegeleverde originele Wijziging_TSP.js.
