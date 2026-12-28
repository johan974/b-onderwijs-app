# Berea gemeente onderwijs

Nederlandstalige Angular-PWA met losse HTML-studies en een lokale selectie Bijbelverzen. Publiceer de bestanden op een eigen HTTPS-adres. Alle benodigde beelden, teksten, lettertypen van het apparaat en programmacode werken zonder externe diensten. Voor lezen is geen account nodig. De host bepaalt wie mag publiceren. Leesplek, lettergrootte en nachtstand worden alleen op het apparaat bewaard.

## Lokaal werken en delen via één link

Gebruik `npm start` voor lokaal ontwikkelen. Open het adres uit de terminal op de ontwikkelcomputer. Een telefoon heeft zijn eigen localhost. Gebruik voor installatie op de telefoon de gepubliceerde HTTPS-link.

Maak een lege repository op GitHub. Kies zelf een naam, bijvoorbeeld `berea-gemeente-onderwijs`. Open PowerShell in de projectmap. Vervang GEBRUIKERSNAAM in de opdracht door je eigen account of organisatie. Gebruik het gekopieerde repositoryadres als je een andere naam kiest.

```powershell
git init -b main
git add .
git status --short
git commit -m "Eerste versie Berea gemeente onderwijs"
git remote add origin https://github.com/GEBRUIKERSNAAM/berea-gemeente-onderwijs.git
git push -u origin main
```

Controleer vóór de commit de lijst met bestanden. Bij een openbare repository zijn ook de studiebronnen en het bestand met HSV-verzen openbaar. De mappen node_modules en dist en de zipbestanden staan in .gitignore. Gebruik daarna voor wijzigingen `git add .`, `git commit -m "Onderwijs bijgewerkt"` en `git push`.

GitHub bewaart de broncode. Publiceer de inhoud van `dist/browser` bij een HTTPS-host naar keuze. Je kunt later ook een host aan de repository koppelen die bij een push `npm ci` en `npm run build` uitvoert en `dist/browser` publiceert. De URL van de gepubliceerde startpagina is de link die je deelt. Er is geen download van een zipbestand of GitHub-account nodig voor de lezers.

Wie GitHub ook als host wil gebruiken, kan onder **Settings → Pages** GitHub Actions kiezen en in een [Pages-workflow](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages) de inhoud van `dist/browser` als Pages-artifact aanbieden. De standaardlink voor een project is `https://GEBRUIKERSNAAM.github.io/berea-gemeente-onderwijs/`. Dit is optioneel.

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
2. Kopieer voor een nieuw onderwerp een pagina naar bijvoorbeeld `public/inhoud/gebed.html`. Voeg in `public/inhoud/index.json` de naam `"gebed"` toe aan `onderwerpen`. De volgorde in de lijst bepaalt de leesvolgorde. Gebruik kleine letters, cijfers en verbindingsstreepjes.
3. Maak voor een nieuwe serie een eigen map onder `public/inhoud`. Een serie met de naam `gebedsleven` en twee bestanden `begin.html` en `luisteren.html` krijgt in de lijst `series` het volgende object.

```json
{
  "id": "gebedsleven",
  "titel": "Leven met gebed",
  "beschrijving": "Een inleiding en een eerste studie.",
  "delen": ["begin", "luisteren"]
}
```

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

Eén keuze in **public/inhoud/index.json** bepaalt de vertaling voor de hele app, inclusief het label in het leesvenster.

```json
"vertaling": "HSV"
```

De actieve bron is `public/inhoud/hsv.json`. Gebruik één sleutel per vers, bijvoorbeeld `"Johannes 17:3"`. Vul in JSON de volledige bijbehorende tekst in. Voor een nieuw gedeelte voeg je alleen de ontbrekende verzen toe. Voor een heel hoofdstuk moeten alle verzen van dat hoofdstuk in het bestand staan. De lezer toont maximaal twintig verzen tegelijk.

| Getoonde verwijzing | href in HTML |
| --- | --- |
| Johannes 17:3 | `#vers/Johannes_17:3` |
| 1 Korinthe 13:1-7 | `#vers/1_Korinthe_13:1-7` |
| Romeinen 8:1,23 | `#vers/Romeinen_8:1,23` |
| Psalm 139 | `#vers/Psalm_139` |

Voor de latere overstap plaats je een compleet bestand `public/inhoud/ebv.json` met dezelfde sleutels en de desbetreffende EBV-teksten. Wijzig op de aangegeven plek HSV in EBV. Alle koppelingen blijven werken. De publicatiecontrole keurt ontbrekende expliciete verzen af. Controleer bij een andere versnummering en bij hele hoofdstukken ook de inhoud. Letterlijke citaten die al in een HTML-studie staan blijven deel van de brontekst.

Bron van de losse versteksten: Herziene Statenvertaling, Copyright ©2010/2016 Stichting HSV. Zie [gebruik HSV-teksten](https://herzienestatenvertaling.nl/over-hsv) en [de officiële leesomgeving](https://herzienestatenvertaling.nl/teksten/johannes/17). Voor een publieke bronrepository verdient ook de afzonderlijke verspreiding van het JSON-bestand aandacht. Controleer voor publicatie de gebruiksrechten van het studiemateriaal en van de meegeleverde afbeelding uit Word. De voorbeeldserie bevat eigen Nederlandse samenvattingen van het aangeleverde boek van Wayne Barber.

## Publiceren en bijwerken

Na de eerste build op de beheercomputer volstaat voor een wijziging in de inhoud één opdracht.

```sh
npm run bijwerken
```

Het hulpprogramma leest de HTML-titels en de volgorde, controleert de pagina’s en bestanden en maakt een nieuwe catalogus en offlineversie met de bestaande Angular-bundel. Bij een fout zie je welk bestand of vers aandacht nodig heeft. Los die fout op en voer de opdracht opnieuw uit. Publiceer alleen na een succesvolle controle. De server heeft uitsluitend de statische bestanden nodig.

- Zet de inhoud van `dist/publicatie` op dezelfde locatie. Wissel bij voorkeur de hele map in één keer. Bij afzonderlijke uploads komen de bestanden voorop, gevolgd door `catalogus.json` en als laatste `sw.js`. Vermijd dubbele versies op de server.
- Voor wijzigingen in Angular, de app-opmaak, de installatie-iconen of de offlinecode gebruik je `npm run build` en publiceer je `dist/browser`.
- De app controleert op updates bij het starten, bij terugkeer, bij herstel van de verbinding en elk uur zolang de app zichtbaar is. Alleen een volledig gedownloade en gecontroleerde versie krijgt de knop **Nu bijwerken**. De leesplek blijft bewaard. Na het sluiten van alle vensters kan de gereedstaande versie vanzelf actief worden.
- Wacht voor de eerste offlinetest op **Offline beschikbaar**. De knop Installeren gebruikt het browserdialoogvenster waar beschikbaar. iPhone en iPad tonen uitleg voor Safari. Open de geïnstalleerde app ook eenmaal online. Als een gebruiker de sitegegevens wist, moet de app opnieuw worden geladen.

## Hosting en verhuizing

Gebruik een eigen HTTPS-map met een leesbare index.html en JavaScript-MIME-type voor sw.js. Geef sw.js en index.html `Cache-Control: no-cache`. Behoud de exacte bestanden, inclusief regelafbrekingen, bij het overzetten. Automatische HTML-minificatie door de host kan de volledigheidscontrole verstoren. Geef de webapp alleen leesrechten. Schakel directorylijsten uit. Stel waar mogelijk HTTP-headers in voor `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` en `Permissions-Policy: camera=(), microphone=(), geolocation=()`. De app bevat zelf een aanvullende Content Security Policy. Publiceer uitsluitend de publicatiemap. Houd bronbestanden die niet voor lezers bedoeld zijn buiten de webmap en de publieke repository.

Voor verhuizing upload je dezelfde app eerst naar de nieuwe map. Stel in de oude uitgave `verhuisadres` in op de volledige nieuwe HTTPS-link met afsluitende slash en publiceer daar de wijziging. Houd het oude adres beschikbaar totdat lezers de melding hebben kunnen ophalen. De link **Open de nieuwe locatie** brengt ze naar de nieuwe app. Een verhuizing naar een ander domein vereist een nieuwe installatie. De leesplek en offlineopslag horen bij het oude adres.

## Controles

`npm run inhoud` controleert de bron en genereert de lokale catalogus. `npm test` test verwijzingen, de vertaalkeuze, de HTML-controles en het gedrag van de offlineversie bij netwerkuitval en een onvolledige update. De publicatiestap weigert onder meer scripts, externe afbeeldingen, ongewenste HTML-attributen, ongeldige bestandsnamen en ontbrekende versteksten. Deel nooit beheersleutels of wachtwoorden via de repository.
