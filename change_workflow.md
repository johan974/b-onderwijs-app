# Tekstwijzigingen verzamelen

1. **Telefoon** · Tik in een studie op het potlood, dan op een alinea. Bewerk **Nieuw** en tik op **Bewaar**. **Annuleren** gooit je laatste bewerking weg. Herhaal voor andere alinea’s.
2. **Online** · Ga naar **Menu → Mijn voorstellen → Open GitHub-issue**. Controleer het ingevulde formulier en tik op **Create**. Doe dit per voorstel. Verwijder het lokale concept pas als het openbare issue op GitHub staat.
3. **Desktop** · Gebruik een schone checkout met Git, Node.js 24 en [GitHub CLI](https://cli.github.com/). Meld je eenmalig aan met `gh auth login`. Kies de nummers van de [open issues](https://github.com/johan974/b-onderwijs-app/issues?q=is%3Aissue+is%3Aopen) en voer in de projectmap uit:

   ```sh
   npm run review -- 123 124 --pr
   ```

   Dit maakt één branch `feature/review-123-124` vanaf `master`, controleert de inhoud en tests, commit de wijzigingen, pusht en opent één concept-PR. Laat `--pr` weg voor alleen de lokale branch en commit.
4. **GitHub** · Controleer de verschillen, kies **Ready for review** en voeg na goedkeuring samen. GitHub sluit de gekoppelde issues bij de merge.

Voer na handmatige wijzigingen `npm run inhoud` uit om alle gekoppelde Bijbelverwijzingen te controleren tegen de gekozen lokale vertaling.
