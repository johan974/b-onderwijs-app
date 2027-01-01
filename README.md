# Berea gemeente onderwijs

Nederlandstalige Angular-PWA met losse HTML-studies en een lokale selectie Bijbelverzen. Publiceer de bestanden op een eigen HTTPS-adres. Alle benodigde beelden, teksten, lettertypen van het apparaat en programmacode werken zonder externe diensten. Voor lezen is geen account nodig. De host bepaalt wie mag publiceren. Leesplek, lettergrootte en nachtstand worden alleen op het apparaat bewaard.

Via **Menu → Mijn leesgegevens** kies je **Exporteren** om een bestand zoals `berea-student-20270103-040506.json` op te slaan. Met **Back-up delen** open je het deelmenu. De app deelt dezelfde gegevens als `.txt` voor telefoons die JSON-bestanden blokkeren. Je kunt zowel `.txt` als `.json` importeren. Als delen niet lukt, kun je het opgeslagen bestand zelf versturen. Kies op het andere apparaat **Menu → Mijn leesgegevens**, selecteer het bestand en tik op **Importeren**. Als de app gegevens moet overslaan, zie je eerst hoeveel en kun je annuleren. Gelezen studies worden samengevoegd. Bij dubbele instellingen en leesplekken krijgt het bestand voorrang. De app heropent na de import. Voorstellen en aanmeldgegevens vallen buiten de overdracht.

## Wijzigingen voorstellen

Kies in een studie het gewone potlood voor tekst of het donkere potlood voor HTML. Tik daarna op een alinea of lijstitem. In de HTML-editor kun je onder het gekozen blok een nieuw blok van hetzelfde type toevoegen. Zet bijvoorbeeld twee regels met elk een volledig `<li>…</li>` in het veld. Beide regels komen samen in één ReviewIssue. Gebruik voor Bijbellinks de vorm `<a href="#vers/Johannes_3:16">Johannes 3:16</a>`.

Maak het veld leeg en kies **Verwijdering voorstellen** om de hele alinea of het lijstitem te laten verwijderen. Onder **Mijn voorstellen** kun je het concept teruglezen en bewerken.

## Lokaal werken en delen via één link

Gebruik `npm start` voor lokaal ontwikkelen. Open het adres uit de terminal op de ontwikkelcomputer. Een telefoon heeft zijn eigen localhost. Gebruik voor installatie op de telefoon de gepubliceerde HTTPS-link.

## Van featurebranch naar productie

Deze repository gebruikt `master` als hoofdbranch. Begin iedere wijziging op een eigen branch. Gebruik bijvoorbeeld vanuit een schone, bijgewerkte `master` de volgende opdrachten.

```powershell
git switch master
git pull --ff-only
git switch -c feature/nieuwe-studie
```

Bewerk de bestanden. Selecteer de gewijzigde bestanden in je IDE of met `git add`. Controleer met `git status --short` welke bestanden je gaat delen. Voer vervolgens uit:

```powershell
git commit -m "Nieuwe studie toegevoegd"
git push -u origin HEAD
```

Open op GitHub een pull request (PR) naar `master`. Bij volgende wijzigingen op dezelfde branch volstaat na een nieuwe commit `git push`.

## GitHub Actions

**Vanaf een telefoon** · Open **★** in de Cloudflare-app na de [eenmalige instelling voor beoordelaars](design/worker-setup.md). Kies **Label toevoegen → Testversie bouwen → Testversie starten**. Controleer eerst de tekst in Redactie. Verwijder bij een bestaand label zonder geldige goedkeuring het label en voeg het na controle opnieuw toe. Bij gewijzigde tekst stopt de bouw. De [handleiding](design/automated-publication.md) beschrijft de eenmalige machtigingen, de gedeelde testsite en de automatische publicatie van de redactiesite op Cloudflare.

De workflow `.github/workflows/build.yml` gebruikt een standaard Linux-runner met Node.js 24. Voor beide versies draaien eerst `npm ci` en `npm test`.

| Gebeurtenis | Bouwopdracht | Uitvoer op de runner | Download |
| --- | --- | --- | --- |
| Push naar een andere branch dan `master` | `npm run build:preview` | `dist2/browser/` | `dist2` |
| **Build review preview** op `master` | `npm run build:preview` voor de nieuwe commit | `dist2/browser/` | `dist2` |
| Push naar `master`, ook door een samengevoegde PR | `npm run build` | `dist/browser/` | `dist` |

Goedkeuren geeft toestemming om samen te voegen. De productiebuild begint na de merge. Ook een rechtstreekse push naar `master` publiceert de productieversie, dus bescherm `master` met de regel hieronder. Een gesloten PR zonder merge publiceert niets.

Open **Actions → Berea gemeente bouwen**, kies de geslaagde run bij je commit en klik onder **Artifacts** op **dist2** of **dist**. Pak de zip uit in een lege map. De app staat in `browser/` met de licenties ernaast. Elke run bewaart zijn eigen download zeven dagen. Beide uitvoermappen staan in `.gitignore`. Je kunt de twee bouwopdrachten ook lokaal uitvoeren. Elke opdracht heeft zijn eigen uitvoermap.

### Goedkeuring verplicht maken

Stel als beheerder op GitHub onder **Settings → Rules → Rulesets** een actieve branchregel in voor `master`. Kies **Require a pull request before merging**, stel het aantal vereiste goedkeuringen in op **1** en laat oude goedkeuringen vervallen bij nieuwe commits. Hiervoor is een tweede beoordelaar nodig. Controleer wie de regel mag omzeilen. Zie [GitHub over branchregels](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-a-pull-request-before-merging).

### GitHub Pages voor de telefoon

Deze app is een **projectsite** in de bestaande repository. Open [Settings → Pages](https://github.com/johan974/b-onderwijs-app/settings/pages) en kies bij **Build and deployment → Source** de optie **GitHub Actions**. Dit hoeft maar één keer. Een eigen domein of aparte repository is hiervoor overbodig.

| Versie | Adres om te openen of te installeren |
| --- | --- |
| Productie | [https://johan974.github.io/b-onderwijs-app/](https://johan974.github.io/b-onderwijs-app/) |
| Gedeelde testversie | [https://johan974.github.io/b-onderwijs-app/test/](https://johan974.github.io/b-onderwijs-app/test/) |

Een push op een andere branch dan `master` zet de inhoud van `dist2/browser/` op `test/`. De laatst geslaagde publicatie bepaalt wat iedereen op dit gedeelde testadres ziet. De testversie is openbaar. Push alleen materiaal dat iedereen mag lezen. Een PR uit een fork krijgt geen eigen preview vanuit deze workflow.

GitHub Pages vervangt bij iedere publicatie de hele site. Voor een preview bouwt de workflow de hoofdmap daarom opnieuw vanuit een aparte checkout van `master`. De featurecode komt alleen in `test/`. Houd `master` beschermd zoals hierboven beschreven. Na een merge naar `master` verschijnt de inhoud van `dist/browser/` op het hoofdadres en start `test/` weer met de samengevoegde versie. De app op het testadres heet **Berea TEST** op het beginscherm. Beide versies hebben een eigen offlinecache en leespositie. Ze delen dezelfde weborigin. Gebruik dit uitsluitend voor vertrouwde branches van deze repository.

Open na een geslaagde publicatie het testadres op je telefoon. Op Android tik je op **Installeren**, op iPhone of iPad kies je in Safari **Deel → Zet op beginscherm**. Wacht op **Offline beschikbaar**. Als je een oude versie ziet, kies dan **Nu bijwerken**. De bestanden uit `dist/` en `dist2/` hoeven niet in Git.

### Toegestane branches voor Pages

Ga bij de eerste publicatie naar [Settings → Environments](https://github.com/johan974/b-onderwijs-app/settings/environments) en open **github-pages**. Staat bij **Deployment branches and tags** alleen `master` vermeld? Laat **Selected branches and tags** en de regel voor `master` staan. Kies **Add deployment branch or tag rule → Branch**, vul de exacte naam van je vertrouwde testbranch in (bijvoorbeeld `feature/github-pages`) en sla de regel op.

Gebruik voor elke nieuwe testbranch een eigen regel. GitHub controleert de bevoegdheid voor de hele website, inclusief de hoofdmap. Houd daarom de lijst beperkt tot vertrouwde branches. Verwijder verouderde regels voor testbranches na afloop. Bij een eerdere afwijzing kun je onder **Actions → Berea gemeente bouwen** de run openen en **Re-run jobs → Re-run failed jobs** kiezen.

Na een geslaagde publicatie staan beide links in het overzicht van de run. Je kunt de downloads ook bij een andere HTTPS-host gebruiken.

## Eerste keer

Gebruik Node.js 24.15 of hoger binnen de 24-reeks en npm. Voer de opdrachten uit in de projectmap.

```sh
npm ci
npm test
npm run build
```

Upload **de inhoud van dist/browser** naar een eigen, lege map op de webserver. Geef de lezers het HTTPS-adres van de map met een afsluitende slash. De startpagina is index.html. Een pad zoals /onderwijs/ werkt ook. Het menu gebruikt # in de adressen. Er zijn geen serverroutes, database, externe scripts, absolute domeininstelling of herschrijfregels nodig.

Voor een lokale test van de echte PWA met de meegeleverde Node-installatie en Python, voer na de build `python -m http.server 4300 --bind 127.0.0.1 --directory dist/browser` uit. Open vervolgens http://127.0.0.1:4300/ in een browser. Gebruik Ctrl+C om de server te stoppen. Met `npm start` start je de Angular-ontwikkelversie voor de opmaak, zonder offlinecache. Open de productieversie via de webserver.

## Redactie zonder Angular opnieuw te bouwen

Werk in **public/inhoud**. Bewaar HTML en JSON als UTF-8. In de app staat onder **Stijlen** een voorbeeld van de opmaak.

1. Pas voor een correctie alleen het betreffende HTML-bestand aan. Houd de bestandsnaam gelijk om de leesplek en bladwijzers te bewaren.
2. Elke map heeft een eigen `catalogus.json`. De volgorde in `themas` bepaalt het keuzemenu onder het boeklogo. In een themamap bepaalt `onderwerpen` de volgorde van de uitklapbare groepen. In elke groepsmap bepaalt `delen` de volgorde van de HTML-bestanden. Bij Bijbelboeken staan de HTML-bestanden direct in `public/inhoud/bijbelboeken/` en bepaalt `delen` in die map de boekvolgorde.
3. Voeg bijvoorbeeld `gebed.html` toe in `public/inhoud/onderwerpen/basis/` en zet `"gebed"` op de gewenste plaats in `delen` in dezelfde map. Gebruik kleine letters, cijfers en verbindingsstreepjes. Gebruik binnen Onderwerpen unieke bestandsnamen, ook tussen groepen.
4. Verplaats een deel door het HTML-bestand te verplaatsen en de twee lokale lijsten aan te passen. Voor een nieuw boek voeg je bijvoorbeeld `"gebedsleven"` toe aan `onderwerpen` in `boeken/catalogus.json`. Maak de map `boeken/gebedsleven/` met `begin.html`, `luisteren.html` en deze `catalogus.json`.

```json
{
  "titel": "Leven met gebed",
  "beschrijving": "Een inleiding en een eerste studie.",
  "delen": ["begin", "luisteren"]
}
```

Met `npm run inhoud` controleer je de mappen en bouw je de gezamenlijke `public/catalogus.json`. Bewerk alleen de bronbestanden onder `public/inhoud/`.

Gebruik in HTML bijvoorbeeld het volgende.

```html
<h1>God zoeken in gebed</h1>
<img src="inhoud/beelden/veld.webp" alt="Een veld in de ochtendzon">
<p>Een korte inleiding.</p>
<h2>Jezus bidt</h2>
<p>Welke woorden vallen je op?</p>
<aside>Lees ook <a href="#vers/Johannes_17:3">Johannes 17:3</a>.</aside>
```

Laat de afbeelding weg wanneer die ontbreekt. Plaats eigen afbeeldingen in `public/inhoud/beelden/`. Gebruik PNG, JPEG of WebP met een korte alt-tekst, een naam in kleine letters en minder dan 8 MB per bestand. Gebruik bij voorkeur compacte afbeeldingen, omdat alle lezers de volledige inhoud offline krijgen.

De bestanden `public/introductie.html`, `public/over.html` en `public/stijlen.html` zijn ook direct te wijzigen. Verwijder later het item Stijlen uit de menulijst in `src/main.ts` en voer dan één keer de volledige build uit. De pagina is leesbaar voor iedereen. Er is geen beheerdersinterface in de publieke app.

## Externe hulpmiddelen

Bewerk `public/externe-hulpmiddelen.html` en voer na de eerste build `npm run bijwerken` uit. Kopieer voor een extra link een bestaande lijstregel. Gebruik een volledig HTTPS-adres en behoud `target="_blank" rel="noopener noreferrer"`. De app bewaart de pagina offline. Een link opent de website of download in een apart tabblad zodra de lezer erop tikt. De bestanden van deze websites worden niet meegeleverd.

## Bijbelteksten

Eén keuze in **public/inhoud/catalogus.json** bepaalt de vertaling voor de hele app, inclusief het label in het leesvenster.

```json
"vertaling": "HSV"
```

De actieve bron is `public/inhoud/hsv.json`. Gebruik één sleutel per vers, bijvoorbeeld `"Johannes 17:3"`. Bij een hoofdstuklink zoals Psalm 139 volstaat vers 1. De lezer toont ook de overige lokaal beschikbare verzen in dat hoofdstuk, maximaal twintig tegelijk. Een reeks zoals 1 Korinthe 12–14 vereist vers 1 van elk hoofdstuk. Bij expliciete versnummers is de hele aangegeven passage vereist.

### Ontbrekende HSV-verzen via GitHub aanvullen

Bij een push controleert GitHub Actions de gekoppelde verzen in nieuwe en gewijzigde HTML-bestanden. Op een werkbranch vergelijkt de workflow met het vertakkingspunt van `master`. Op `master` vergelijkt hij met de vorige versie. De build gebruikt de aanvullingen meteen en opent bij wijzigingen een PR met alleen `public/inhoud/hsv.json`. Voeg die PR samen in de gekozen branch om de aanvulling te bewaren. Bij voorstellen uit Redactie staan de verzen al in de concept-PR met de studiewijzigingen.

Voor een controle van alle studies kun je de workflow ook handmatig starten.

1. Kies **Actions → Ontbrekende HSV-verzen aanvullen → Run workflow**. Kies de branch met de nieuwe verwijzingen en start de workflow. De workflow moet eerst op de standaardbranch staan. Schakel voor het openen van de PR bij **Settings → Actions → General → Workflow permissions** de optie **Allow GitHub Actions to create and approve pull requests** in.
2. De workflow leest de koppelingen uit de catalogus, haalt de ontbrekende teksten uit de officiële HSV-leesomgeving en controleert de inhoud en de tests. Bij een ongeldige verwijzing of een fout in de bron stopt de run. Corrigeer een ongeldige link in de HTML en start opnieuw.
3. Open de PR via het overzicht van de run, controleer de toegevoegde verzen en voeg de PR samen in de gekozen branch. Alleen `public/inhoud/hsv.json` komt in de PR. Bij een complete selectie meldt het overzicht dat alle verzen aanwezig zijn.

Gebruik lokaal `npm run hsv -- --changed` voor de gewijzigde en nieuwe studies sinds de laatste commit, of `npm run hsv` voor alle studies. Voer daarna `npm run inhoud` en `npm test` uit. De gewone lokale build controleert de selectie offline.

| Getoonde verwijzing | href in HTML |
| --- | --- |
| Johannes 17:3 | `#vers/Johannes_17:3` |
| 1 Korinthe 13:1-7 | `#vers/1_Korinthe_13:1-7` |
| Romeinen 8:1,23 | `#vers/Romeinen_8:1,23` |
| Psalm 139 | `#vers/Psalm_139` |
| 1 Korinthe 12-14 | `#vers/1_Korinthe_12-14` |
| Efeze 4:25-5:2 | `#vers/Efeze_4:25-5:2` |

Voor de latere overstap plaats je een compleet bestand `public/inhoud/ebv.json` met dezelfde sleutels en de desbetreffende EBV-teksten. Wijzig op de aangegeven plek HSV in EBV. Alle koppelingen blijven werken. De publicatiecontrole keurt ontbrekende expliciete verzen af. Controleer bij een andere versnummering en bij hele hoofdstukken ook de inhoud. Letterlijke citaten die al in een HTML-studie staan blijven deel van de brontekst.

Bron van de losse versteksten: Herziene Statenvertaling, Copyright ©2010/2016 Stichting HSV. Zie [gebruik HSV-teksten](https://herzienestatenvertaling.nl/over-hsv) en [de officiële leesomgeving](https://herzienestatenvertaling.nl/teksten/johannes/17). Voor een publieke bronrepository verdient ook de afzonderlijke verspreiding van het JSON-bestand aandacht. Controleer voor publicatie de gebruiksrechten van het studiemateriaal en van de meegeleverde afbeelding uit Word. Het eerste boek bevat eigen Nederlandse samenvattingen van het aangeleverde boek van Wayne Barber.

## Publiceren en bijwerken

Na de eerste build op de beheercomputer volstaat voor een wijziging in de inhoud één opdracht.

```sh
npm run bijwerken
```

Het hulpprogramma leest de HTML-titels en de volgorde, controleert de pagina’s en bestanden en maakt een nieuwe catalogus en offlineversie met de bestaande Angular-bundel. Bij een fout zie je welk bestand of vers aandacht nodig heeft. Los die fout op en voer de opdracht opnieuw uit. Publiceer alleen na een succesvolle controle. De server heeft uitsluitend de statische bestanden nodig.

- Zet de inhoud van `dist/publicatie` op dezelfde locatie. Wissel bij voorkeur de hele map in één keer. Bij afzonderlijke uploads komen de bestanden voorop, gevolgd door `catalogus.json` en als laatste `sw.js`. Vermijd dubbele versies op de server.
- Voor wijzigingen in Angular, de app-opmaak, de installatie-iconen of de offlinecode gebruik je `npm run build` en publiceer je `dist/browser`.
- De app controleert op updates bij het starten, bij terugkeer, bij herstel van de verbinding en elk uur zolang de app zichtbaar is. De app controleert de bestanden uit de vorige offlineversie aan de hand van hun SHA-256-hash en haalt alleen nieuwe, gewijzigde of beschadigde bestanden op. De knop **Nu bijwerken** verschijnt zodra de hele versie gecontroleerd en lokaal opgeslagen is. De leesplek blijft bewaard. Na het sluiten van alle vensters kan de gereedstaande versie vanzelf actief worden.
- Wacht voor de eerste offlinetest op **Offline beschikbaar**. De knop Installeren gebruikt het browserdialoogvenster waar beschikbaar. iPhone en iPad tonen uitleg voor Safari. Open de geïnstalleerde app ook eenmaal online. Als een gebruiker de sitegegevens wist, moet de app opnieuw worden geladen.

## Hosting en verhuizing

Gebruik een eigen HTTPS-map met een leesbare index.html en JavaScript-MIME-type voor sw.js. Geef sw.js en index.html `Cache-Control: no-cache`. Behoud de exacte bestanden, inclusief regelafbrekingen, bij het overzetten. Automatische HTML-minificatie door de host kan de volledigheidscontrole verstoren. Geef de webapp alleen leesrechten. Schakel directorylijsten uit. Stel waar mogelijk HTTP-headers in voor `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` en `Permissions-Policy: camera=(), microphone=(), geolocation=()`. De app bevat zelf een aanvullende Content Security Policy. Publiceer uitsluitend de publicatiemap. Houd bronbestanden die niet voor lezers bedoeld zijn buiten de webmap en de publieke repository.

Voor verhuizing upload je dezelfde app eerst naar de nieuwe map. Stel in de oude uitgave `verhuisadres` in op de volledige nieuwe HTTPS-link met afsluitende slash en publiceer daar de wijziging. Houd het oude adres beschikbaar totdat lezers de melding hebben kunnen ophalen. De link **Open de nieuwe locatie** brengt ze naar de nieuwe app. Een verhuizing naar een ander domein vereist een nieuwe installatie. De leesplek en offlineopslag horen bij het oude adres.

## Controles

`npm run inhoud` controleert de bron en genereert de lokale catalogus. `npm test` test verwijzingen, de vertaalkeuze, de HTML-controles en het gedrag van de offlineversie bij netwerkuitval en een onvolledige update. De publicatiestap weigert onder meer scripts, externe afbeeldingen, ongewenste HTML-attributen, ongeldige bestandsnamen en ontbrekende versteksten. Deel nooit beheersleutels of wachtwoorden via de repository.
