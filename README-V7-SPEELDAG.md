ADL2000 – V7 speeldag-layout + TSP native

Deze versie bouwt verder op de lokale ADL2000-testversie met:
- login/registratieschermen en lokaal beheer (oude Cloudflare-auth blijft voorlopig aanwezig);
- berichteninterface als lokale voorbeeldweergave;
- pushmeldingsinstellingen als UI-voorbereiding;
- native Wijziging TSP-weergave op basis van de officiële ADL-data;
- bestaande KVA-resultaat-/detailweergave.

Nieuwe aanpassing Speeldag:
- beide spelersnamen staan bovenaan naast elkaar;
- de statistieken staan direct onder de bijbehorende naam;
- de cijfers staan horizontaal naast elkaar zoals in de vroegere tabel;
- BRT/beurten staat één keer centraal en is gemeenschappelijk voor beide spelers;
- GSP-resultaat blijft groen, rood of oranje aangeduid.
- dezelfde leesbare partijweergave wordt ook gebruikt bij KVA-details.

Cacheversie service worker: adl2000-v19.
Appversie: 14.

LET OP:
Dit is een lokale ontwikkelversie. De berichten zijn nog geen echte Supabase-berichten.
Supabase-auth, databaseschema, RLS, realtimegesprekken en automatische wedstrijdberichten moeten nog worden ingesteld.
De bestaande Cloudflare D1-accountmodule is in deze build nog niet vervangen.
Niet naar de publieke GitHub-website pushen vóór de Supabase-migratie en volledige test.
