ADL2000 – Gebruikersbeheer V3

AANPASSINGEN
- Beheerder kan nu elk spelersaccount volledig verwijderen, ook goedgekeurde accounts.
- Verwijderen vraagt eerst een bevestiging.
- Verwijderen is definitief en verwijdert ook het bijhorende Supabase Auth-account.
- Oude verwijzingen in de tijdelijk uitgeschakelde berichtendienst worden vooraf opgeruimd.
- Wachtwoordcontrole in de app is verlaagd van 10 naar 6 tekens.

BELANGRIJK OVER WACHTWOORDEN
Supabase Hosted Auth hanteert minimaal 6 tekens. Een limiet van 4 tekens kan de Supabase-server dus alsnog weigeren. De app gebruikt daarom 6 tekens als minimum; wachtwoorden van 6 tekens of langer werken.

INSTALLATIE
1. Maak een backup van de huidige index.html, app.js en sw.js.
2. Vervang in de GitHub Desktop repository deze drie bestanden door de versies uit dit pakket.
3. Commit en Push naar main.
4. De Edge Function admin-delete-user is al gepubliceerd in Supabase. Publiceer die niet opnieuw.
5. Herlaad de app volledig (Ctrl+F5) en test Gebruikersbeheer en de update-popup.

SUPABASE SQL
De migratie uit de vorige V2-installatie staat nog in deze map ter referentie. Die migratie is al uitgevoerd en moet NIET opnieuw worden uitgevoerd.

GEBRUIK
In Gebruikersbeheer staat bij elk spelersaccount nu de knop Verwijderen. De actie vraagt bevestiging en verwijdert alleen spelersaccounts; het beheerdersaccount kan niet via deze knop verwijderd worden.

UPDATE-POPUP
De popup is bijgewerkt en toont nu:
- Rechtzetting van Bilhart-Mintjens Decor in de KVA-ranking.
- Toevoeging van TSP-gegevens.
- Beveiliging: aanmelden is vereist.
- Nieuwe layout van de tab Speeldag.
De appversie is verhoogd naar 28 en de service-worker-cache naar v32, zodat de popup en bestanden opnieuw worden geladen.
