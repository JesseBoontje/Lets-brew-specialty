# Lets Brew GitHub-overdracht

Bijgewerkt op 1 december 2026.

## Startpunt

Deze overdracht hoort bij de synchronisatie van de live Lets Brew-app naar
[JesseBoontje/Lets-brew-specialty](https://github.com/JesseBoontje/Lets-brew-specialty).

| Onderdeel | Versie |
| --- | --- |
| GitHub-basis vóór deze synchronisatie | `4c80bdf6bfc370b6842e3a0d2057e4ff552ebb6e` |
| Commit met de live code | `22cb14eaf9befb8d968cfaf030ab4710094e24e1` |
| Git-tree van de live code | `1abfd3821bb2751cbb319b4e7c522ce60ed44018` |
| Cloudflare Worker `lets-brew-specialty` | versie 57 · `328ec86c-514d-4d25-a3ac-5fae3c7f710c` |
| Serviceworkercache | `scc-v148` |

De synchronisatiebranch `sync/lets-brew-live-v147` bevat de 22 appcommits vanaf de
GitHub-basis, deze overdracht en de
[MCP-opdracht voor Claude](lets-brew-mcp-opdracht-voor-claude.md). Het doel is
de bestaande [live app](https://letsbrew.djez.app/) met een reviewbare pull
request in GitHub vast te leggen.

## Wat er live staat

- De splash gebruikt 750 ms per afbeelding. Settings staat in de onderbalk.
  Home heeft New Bean naast de Coffee Coach.
- New Brew deelt de keuze van boon en methode tussen filter en espresso.
  Filterschema's zijn handmatig of met AI in te vullen. De bestaande coach
  toont de bijpassende tekening, timer en stappen.
- De Coffee Coach op Home adviseert een zetmethode en recept uit de
  beschikbare methodes. Hij krijgt relevante Learn-fragmenten, eigen
  cupping-notities, notities van de brander, streek en apparatuur mee.
  Goedgekeurde voorstellen openen in de Pour Coach of Espresso Dial-in.
  Feedback gebruikt hetzelfde smaakdoel voor de volgende poging.
- Learn → Cupping heeft de oorspronkelijke blinde sessie, het bestaande
  smaakwiel en een route om eerdere resultaten op naam te bewaren.
- Back en terugvegen delen de navigatiegeschiedenis. Concepten voor een
  boon en cupping kunnen lokaal worden hervat.
- Brews opent direct het logboek My brews. Met Edit corrigeer je dezelfde
  zetbeurt. Brew again bewaart een aparte vervolgzetbeurt met een link naar
  de vorige, zodat beide maalstanden en resultaten vergelijkbaar blijven.
- De foutafhandeling voor Anthropic en ElevenLabs is bijgewerkt en live
  spreken is verwijderd.
- De accountinterface bevat e-mail, Google, Apple en passkeys. De migratie
  `0003_auth_methods` is live. De providerinstellingen staan in
  [Inlogmethodes](inlogmethodes.md). De nieuwe opties hangen af van de
  ingestelde providers.

## Een volgende wijziging opleveren

1. Haal `origin/main` op en controleer of de meest recente live release
   erin zit. Als deze synchronisatie nog ter review staat, baseer vervolgwerk
   dat de live code nodig heeft op de synchronisatiebranch.
2. Werk vanaf een featurebranch en volg de controles in
   [de GitHub-workflow](../.github/workflows/security.yml).
3. Leg in de PR vast welke tests zijn uitgevoerd. Noteer na uitrol de
   Git-commit, Cloudflare-versie en serviceworkercache.
4. Houd GitHub als bron voor deploys. Als een wijziging eerst live moet,
   bewaar de exacte Git-commits en werk de overdracht bij zodat de volgende
   sessie het verschil kan terugvinden.

De build, 61 Node-tests en 47 tests in mobiele Chromium slaagden. Twee bestaande tests voor de exacte teksten van AI- en stemfouten vallen buiten deze wijziging. De app is al uitgerold naar Cloudflare.
