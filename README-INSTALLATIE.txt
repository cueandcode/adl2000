ADL2000 – spelersregistratie + volledig gebruikersbeheer (V2)

DOEL
- Spelers registreren met voornaam, familienaam en wachtwoord; geen echt e-mailadres vragen.
- Na registratie meteen aanmelden en daarna pas de officiële ADL-speler uit de lijst kiezen.
- De account blijft pending tot de beheerder ze goedkeurt.
- Beheerder blijft aanmelden met het bestaande e-mailadres en wachtwoord.
- Berichtendienst blijft uit de app.

BELANGRIJK OVER SUPABASE
1. Ga naar Authentication → Sign In / Providers → Email.
2. Schakel Confirm email UIT en sla op.
3. Laat Allow new users to sign up AAN.
   Zonder Confirm email geeft Supabase bij signUp meteen een sessie terug en markeert het de interne Auth-email als bevestigd. Dit is nodig omdat spelers geen echt e-mailadres gebruiken.
4. Het publieke profiel bewaart voor spelers geen e-mailadres (email = NULL). Supabase Auth gebruikt intern een deterministische, niet-bezorgbare identifier onder accounts.adl2000.invalid.
5. De admin-login blijft e-mail + wachtwoord. Bestaande admin-accountgegevens worden niet gewijzigd.

BESTANDEN
- index.html
- app.js
- sw.js
- supabase/migrations/202612200002_name_password_player_accounts.sql
- supabase/functions/claim-player/index.ts (bestaande Edge Function ter referentie; niet opnieuw deployen)

INSTALLATIEVOLGORDE
1. Maak een backup van de huidige index.html, app.js en sw.js.
2. In Supabase: schakel Confirm email UIT zoals hierboven. Niet Allow signups.
3. Voer de SQL-migratie exact één keer uit in SQL Editor.
4. Vervang lokaal in GitHub Desktop uitsluitend index.html, app.js en sw.js door de bestanden uit dit pakket.
5. Controleer dat GitHub Desktop drie gewijzigde bestanden toont, commit en Push origin.
6. Hard refresh / heropen de PWA.
7. Test eerst met één nieuwe testaccount: voornaam + familienaam + wachtwoord.
8. Na directe aanmelding moet het scherm “Kies jouw ADL-speler” verschijnen. Selecteer de juiste speler; de bestaande claim-player Edge Function verifieert de officiële speler opnieuw.
9. Beheerder ziet de aanvraag in Beheeraccounts en kan ze goedkeuren/weigeren.
10. In Gebruikersbeheer controleer je of de account in de lijst staat en de status In afwachting heeft. Je kunt zoeken op accountnaam, ADL-speler, ploeg of afdeling en filteren op status.
11. Test daarna aanmelden met de naam + wachtwoord. Admin blijft aanmelden met bestaand e-mailadres + wachtwoord.

GEDRAG EN BEPERKINGEN
- De interne Auth-email wordt berekend op basis van de genormaliseerde voornaam + familienaam. Twee spelers met exact dezelfde genormaliseerde naam kunnen daardoor niet afzonderlijk registreren. Als zulke naamgenoten bestaan, voeg vóór uitrol een extra unieke loginwaarde toe (bijvoorbeeld een zelfgekozen gebruikersnaam); forceer geen willekeurige keuze.
- Er is geen e-mailgebaseerd wachtwoordherstel voor spelers. Bij vergeten wachtwoord moet de beheerder het account via Supabase Auth resetten of een aparte beheerdersresetprocedure gebruiken.
- Confirm email UIT is een projectbrede instelling. Nieuwe e-mailaccounts in dit Supabase-project worden dan ook niet meer per e-mail geverifieerd. De bestaande adminlogin blijft werken, maar de instelling verzwakt e-mailbezit-verificatie voor eventuele toekomstige accounts.
- Nieuwe spelers worden pas goedgekeurd nadat ze hun officiële ADL-speler hebben geselecteerd. De servercontrole blokkeert een speler-ID die al aan een ander account gekoppeld is.
- De app bevat geen berichtendienst; de bestaande berichtenbackend/database wordt niet verwijderd.

VEILIGHEID
- Er wordt geen service_role key in de frontend geplaatst.
- De frontend verstuurt alleen het officiële speler-ID naar de bestaande claim-player Edge Function.
- Die Edge Function haalt naam, ploeg en afdeling opnieuw op uit de officiële ADL Worker.


GEBRUIKERSBEHEER V2
- De beheerder ziet alle profielen met role = player, niet alleen de openstaande aanvragen.
- De lijst toont ADL-speler, ploeg, afdeling, accountnaam, registratiedatum en status.
- De vier tellers tonen totaal, in afwachting, goedgekeurd en overige statussen.
- Zoeken en statusfilter werken lokaal op de opgehaalde lijst.
- Alleen accounts met status pending krijgen de knoppen Goedkeuren en Afwijzen.
- De lijst gebruikt de bestaande RLS-toegang voor beheerders; er wordt geen publieke toegang tot profielen toegevoegd.

LET OP BIJ GELIJKE NAMEN
De huidige V1-login maakt een interne Auth-identificatie op basis van de genormaliseerde voornaam + familienaam. Twee personen met dezelfde genormaliseerde naam kunnen daardoor niet allebei een account aanmaken. Voor uitrol bij naamgenoten moet eerst een extra unieke loginwaarde worden toegevoegd.
