# Lets Brew Specialty

Een lokale koffie-werkplek zonder inlogscherm. Iedere gebruiker koopt eigen
API-tegoed en voert een eigen Anthropic- of OpenAI-sleutel in bij Instellingen →
Appinstellingen → AI. Sleutels blijven in het tabbladgeheugen en worden niet in
IndexedDB, back-ups, logs of een gedeelde backend bewaard. Een ChatGPT-abonnement
bevat geen API-tegoed.

## De structuur

- **Bonen:** actieve zakken, lege zakken en een verlanglijst. Een lege zak heeft
  geen invloed op de zichtbaarheid van het logboek.
- **Zetmethodes:** je apparatuur en de manier van zetten. Espresso, filter,
  mokka pot en padmachine blijven inhoudelijk verschillende methodes.
- **Recepten:** herbruikbare plannen. Basisrecepten en eigen recepten staan in
  één bibliotheek, met familie- en methodefilters. Espresso en filter gebruiken
  dezelfde editor, met passende eenheden en stappen. Mokka en Senseo hebben
  eigen basisrecepten en gebruiken geen espresso-pomp-dial-in.
- **Logboek:** iedere gemeten kop en dial-in-poging, met een eigen id. Oude
  pogingen worden niet meer samengevouwen of overschreven. Een record bewaart een
  momentopname van de gebruikte boon en het recept. Oudere beperkte dial-in-
  metingen worden als zodanig getoond; verloren informatie wordt niet verzonnen.
- **Koffiecoach:** geselecteerde bonen, recepten, eigen apparatuur en maximaal
  twaalf relevante eerdere brews leveren de context. Foto’s en sleutels gaan
  niet mee in die context. Notities zijn data, geen instructies. Voorstellen
  worden op ids, verhoudingen, temperatuur, tijdvolgorde en gewichten gecontroleerd.
  Alleen de gebruiker kan een voorstel bewaren of eerst bewerken.

Nieuwe metingen worden niet automatisch omgezet in een recept. ‘Maak hier een
recept van’ neemt expliciet meetwaarden over; zonder historisch stappenplan
moet de gebruiker dat stappenplan zelf aanvullen. Latere receptwijzigingen
veranderen een eerder opgeslagen kop niet.

De migratie naar `dataVersion: 2` behoudt aanwezige gegevens. Een onbekende of
onveilige opslagvorm wordt niet overschreven; opslaan blokkeert en export voor
herstel blijft beschikbaar. Data die een oudere appversie al verwijderde, kan
alleen vanuit een passende oude back-up worden teruggehaald.

## Coachstem

De timers kunnen aanwijzingen voorlezen met ElevenLabs of de telefoonstem.
Voor Lets Brew voice kiest de gebruiker een stem onder Settings → coach voice,
tenzij de Worker al een standaardstem heeft.

## Supabase

Voor betere recepten is geen andere database nodig: de AI gebruikt een gerichte,
read-only projectie van de bestaande IndexedDB. Er zijn geen tabellen of projecten
in de gekoppelde, niet aan Lets Brew herkenbare Supabase-projecten gewijzigd.

Bij een latere keuze voor cloud-back-ups of synchronisatie zijn anonieme sessies
zonder zichtbaar inlogscherm mogelijk, maar eigendoms-RLS, private foto-opslag en
een herstel-/koppelroute zijn dan noodzakelijk. Een anonieme sessie alleen geeft
geen overdracht naar een ander apparaat. Persoonlijke API-sleutels horen ook dan
niet in de cloud-database. Er is nu geen centrale gegevensverzameling gemaakt.

## Bouwen, testen en uitrollen

```sh
npm ci --ignore-scripts
npx playwright install --with-deps chromium webkit
npm run build
npm test
```

Wrangler is vastgezet; de tijdelijke `undici`-override gebruikt de gepatchte
7.30.1 binnen dezelfde major als Miniflare. Controleer deze override opnieuw bij
een Wrangler-update. Deze afhankelijkheden worden niet naar de browser verzonden.

`dist/` bevat alleen publieke app-assets. Testcode, Worker-broncode, configuratie,
documentatie en credentials worden niet als site-assets gekopieerd. De voormalige
monolithische HTML is opgesplitst in CSS, datamodel, controllers en de app
zelf in `app/01..12-*.js` (in laadvolgorde, zie CLAUDE.md). Het
bestaande logo wordt als cachebaar bestand hergebruikt. De geforceerde splash van
3,75 seconden vervalt. De service worker gebruikt een coherent, versiegebonden
app-pakket; nieuwe versies worden atomair geïnstalleerd en na activatie herladen.

De app is op 24 oktober 2026 gepubliceerd op de bestaande origin
`https://letsbrew.djez.app` in de Jesse Boontje-account.
De account-id staat expliciet in de Wrangler-configuratie. De productie-trigger
bouwt met `npm run build` en publiceert alleen `main` met `npx wrangler deploy`.
Andere branches gebruiken `npx wrangler versions upload`: zij vervangen de
liveversie niet. Voor Lets Brew AI en Lets Brew voice gebruikt de Worker
de secrets `ANTHROPIC_API_KEY` en `ELEVENLABS_API_KEY`.

De liveversie doorstond 28 mobiele Chromium/WebKit-controles, plus afzonderlijke
controles op de API-grens, publieke bestanden en offline herstart. Zie het
[uitrolverslag](docs/uitrol-2026-10-24.md). De aparte push-service heeft wel de
beveiligde code en een limiter, maar nog geen opslagbinding, VAPID-configuratie
of actieve cron; dagelijkse achtergrondmeldingen zijn daarom nog niet actief.
