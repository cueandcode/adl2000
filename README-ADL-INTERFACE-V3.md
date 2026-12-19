ADL2000 – Interface V3 (lokale testversie)

In deze versie zijn de nog ontbrekende app-aanpassingen opgenomen:

1. Berichten openen via een tekstballon naast de begroeting op Home.
   De aparte Berichten-ingang is weggehaald uit Overige.
2. Pushmeldingen blijven bovenaan de Berichtenpagina bereikbaar.
   De browsertoestemming en lokale voorkeuren zijn voorbereid; echte pushverzending vereist nog Supabase/push-configuratie.
3. Wijziging TSP is toegevoegd aan Overige.
   De ingebedde officiële ADL-pagina wordt geladen via de nieuwe Worker-route:
   ?type=wijziging-tsp-html
4. Speeldag toont elke individuele partij met spelersnamen naast elkaar en de statistieken eronder, in plaats van de brede horizontale tabel.
5. KVA-resultaten hebben een knop om de individuele partijgegevens te openen. Dit geldt voor poulewedstrijden en knock-outwedstrijden, voor zover ADL2000 individuele details aanlevert.

Bestanden:
- index.html
- app.js
- style.css
- sw.js
- manifest.json
- adllogo.png
- adlicon.png

Belangrijk:
- Dit is een lokale testversie. Nog niet naar GitHub pushen.
- Berichten zijn nog voorbeeldweergave en worden pas echt opgeslagen/verzonden na de Supabase-integratie.
- De TSP-pagina vereist publicatie van adl2000-worker-met-accounts-v5.js naar de bestaande Cloudflare Worker. V5 behoudt de bestaande routes en voegt uitsluitend de TSP HTML-proxyroute toe.
