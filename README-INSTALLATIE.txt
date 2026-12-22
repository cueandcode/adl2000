ADL2000 – automatisch aanmelden zonder zichtbaar loginscherm

Vervang in de root van je GitHub-repository deze drie bestanden:
- index.html
- app.js
- sw.js

Tijdens het herstellen van de bestaande Supabase-sessie toont ADL2000 een korte laadweergave.
Met een geldige sessie opent de app rechtstreeks. Zonder sessie verschijnt het loginscherm.
Afmelden blijft gewoon werken. De cacheversie van de service worker is verhoogd.
Commit en push daarna naar main. Test met Ctrl+F5 of sluit en heropen de app.
