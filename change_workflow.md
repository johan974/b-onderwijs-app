# Tekstwijzigingen verzamelen

Schrijf nieuwe en gewijzigde verwijzingen voluit, bijvoorbeeld `1 Korinthe 14:3` en `Openbaring 19:10`. Je kunt een verwijzing ook verwijderen. De editor maakt de koppelingen automatisch. Controleer in de concept-PR zowel de gewijzigde verwijzingen als de toegevoegde HSV-verzen.

1. **Redactiesite** · Open het eigen adres op `workers.dev` en kies **Menu → Mijn voorstellen → Aanmelden met GitHub**. Tik in een studie op het potlood, dan op een alinea. Bewerk **Nieuw** en tik op **Bewaar en publiceer**. Hiermee geef je toestemming om de oude en nieuwe tekst als openbaar issue onder je GitHub-account te plaatsen.
2. **Verzending** · Bij verbinding verschijnt het issuenummer bij **Mijn voorstellen**. Offline blijft je voorstel op dit apparaat staan. De app verstuurt het zodra je weer online bent met de app open, of wanneer je de app opnieuw opent en met hetzelfde account bent aangemeld. Na maximaal acht uur is opnieuw aanmelden nodig. Kies bij een lokaal concept **Openbaar publiceren** om het alsnog te versturen. Controleer bij een onzekere uitkomst eerst GitHub en kies **Opnieuw controleren**. Als GitHub geen antwoord gaf, blokkeert de server een tweede verzending met hetzelfde verzoeknummer. Controleer dan de bestaande issues voordat je een nieuw voorstel maakt.

   **GitHub Pages** · Op de lezerssite en testsite gebruik je **Menu → Mijn voorstellen → Open GitHub-issue** en daarna **Create**. De redactiesite heeft eigen opslag. Concepten en leesposities horen bij het adres waarop je ze hebt opgeslagen.
3. **Voorstellen bundelen** · Tik in de Cloudflare-app op **★**. Controleer de open issues en tik op **Label toevoegen** of **Label verwijderen** om 1–20 voorstellen met `ready-for-preview` te selecteren. Kies **Testversie bouwen**, controleer alle nummers en bevestig met **Testversie starten**. Gebruik **Issue sluiten** alleen om een voorstel af te wijzen. Start via Redactie. Bij **Label toevoegen** legt de app de goedgekeurde versie vast. Bij gewijzigde tekst of een oud label zonder goedkeuring stopt de selectie. Verwijder het label, bekijk de wijziging opnieuw en voeg het label na akkoord weer toe. GitHub maakt één branch en één concept-PR voor de hele selectie. Open de PR in het overzicht van de run en controleer de gedeelde **Testversie** op `/test/`. Een label blijft staan tot je het verwijdert. Een open review-PR met hetzelfde voorstel blokkeert een dubbele selectie. Zie de [eenmalige instellingen en herstelstappen](design/automated-publication.md).

   **Alternatief op de desktop** · Gebruik een schone checkout met Git, Node.js 24 en [GitHub CLI](https://cli.github.com/). Meld je eenmalig aan met `gh auth login`. Kies de nummers van de [open issues](https://github.com/johan974/b-onderwijs-app/issues?q=is%3Aissue+is%3Aopen) en voer in de projectmap uit:

   ```sh
   npm run review -- 123 124 --pr
   ```

   Dit maakt één branch `feature/review-123-124` vanaf `master`, controleert de inhoud en tests, commit de wijzigingen, pusht en opent één concept-PR. Laat `--pr` weg voor alleen de lokale branch en commit.
4. **Publiceren** · Kies **Vernieuwen** in Redactie. Controleer de testversie en de wijzigingen van de gekoppelde PR. Bij een geslaagde bouw van de actuele versie wordt **Publiceer** groen. Bevestig met **Ja, publiceer** om de PR uit concept te halen en samen te voegen. Vraagt GitHub nog om goedkeuring of controles, rond die dan eerst af en vernieuw de lijst. Controleer na de merge de productiepublicatie op Pages en Cloudflare. Zie de [GitHub App-rechten](design/worker-setup.md).

Voer na handmatige wijzigingen `npm run inhoud` uit om alle gekoppelde Bijbelverwijzingen te controleren tegen de gekozen lokale vertaling.

## Redactiesite instellen

De redactiesite draait op een eigen [Cloudflare Worker](https://www.cloudflare.com/products/workers/) met statische bestanden en één [SQLite Durable Object](https://developers.cloudflare.com/durable-objects/platform/pricing/) per toegelaten GitHub-ID. Kies Workers Free. Bij overschrijding van de gratis limiet blijven voorstellen lokaal bewaard. Gebruik voor de redactie alleen gecontroleerde code uit de productiebranch. De Worker levert de studies zelf en controleert daar de bestandsnaam, regel, oorspronkelijke alinea en opmaak tegen.

1. Maak bij Cloudflare een gratis Workers-account en kies een `workers.dev`-subdomein. Voer in de vertrouwde checkout met Node.js 24 de volgende opdrachten uit. De eerste publicatie dient om het adres vast te leggen. Zonder configuratie weigert de API toegang.

   ```sh
   npm ci
   npm test
   npm run build
   npx wrangler@4 login
   npx wrangler@4 deploy
   ```

2. [Registreer een GitHub App](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app) bij de eigenaar van de repository. Gebruik het exacte HTTPS-adres van de Worker als homepage en dat adres met `/api/callback` als enige callback. Laat gebruikerstokens verlopen. Schakel webhooks, device flow en autorisatie bij installatie uit. Geef **Issues → Read and write** naast de verplichte metadata. Sta installatie alleen op het eigen account toe en installeer de app uitsluitend op de onderwijsrepository. Redacteuren autoriseren de geïnstalleerde app met hun eigen account en hebben zelf toegang tot de repository nodig. Volg voor beheer vanaf je telefoon de [instructies voor Actions en REVIEWER_IDS](design/worker-setup.md).
3. Genereer een **client secret**. Zoek de vaste numerieke GitHub-ID van elke goedgekeurde redacteur op met `gh api users/GEBRUIKERSNAAM --jq .id`. Controleer naam en ID. Gebruik de volgende opdrachten afzonderlijk. Vul de waarden pas in bij de afgeschermde prompts. Houd de geheimen buiten Git, de Angular-build, GitHub Pages en de browser.

   ```sh
   npx wrangler@4 secret put ORIGIN
   npx wrangler@4 secret put CLIENT_ID
   npx wrangler@4 secret put CLIENT_SECRET
   npx wrangler@4 secret put EDITOR_IDS
   ```

   Gebruik voor `ORIGIN` het HTTPS-adres zonder afsluitende slash, bijvoorbeeld `https://berea-redactie.voorbeeld.workers.dev`. Gebruik de Client ID van de GitHub App. Vul voor `EDITOR_IDS` de numerieke ID’s in, gescheiden door komma’s. Vervang die waarde om toegang in te trekken. De server controleert deze lijst bij ieder verzoek. Houd logregistratie van callback-URL’s, cookies, tokens en voorstelteksten uitgeschakeld.
4. Controleer op de redactiesite of aanmelden lukt met een toegestaan account. Publiceer een echte tekstcorrectie en controleer het nummer en de inhoud van het issue. Controleer ook een offline wijziging bij herstel van de verbinding. Een account buiten de lijst moet worden geweigerd. Meld je af op gedeelde apparaten. Voorstellen blijven lokaal leesbaar totdat je ze daar verwijdert.

Voor de eerste automatische publicatie stel je de omgeving [cloudflare-production](design/automated-publication.md) in. Gebruik de handmatige Wrangler-aanmelding uit stap 1 voor de eerste installatie of een gecontroleerd herstel.
