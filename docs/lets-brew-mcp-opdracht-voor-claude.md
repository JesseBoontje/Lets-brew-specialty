# Bouw een Lets Brew MCP voor Claude en andere assistenten

Je werkt in JesseBoontje/Lets-brew-specialty. Bouw een eerste versie van een
externe MCP waarmee ik mijn gesynchroniseerde koffielogboek kan raadplegen en
een zetvoorstel kan openen in Lets Brew.

## Startpunt

- Haal de actuele GitHub-`main` op en volg de
  [GitHub-overdracht](github-overdracht.md) om te controleren of de live code
  erbij zit. De live versie van 30 november 2026 wijst naar commit `4be22ab`.
  Als `main` nog achterloopt, haal de live wijzigingen eerst in via een
  aparte pull request.
- Maak daarna een featurebranch voor de MCP. Lees CLAUDE.md en bekijk
  account-worker.mjs voor account en synchronisatie, brew-model.js voor
  receptvalidatie, brew-workspace.js voor de bestaande Coffee Coach en
  app/04-brew-ai.js voor het doorgeven van een voorstel aan de zetweergave.

## Gewenst gebruik

Ik vraag Claude bijvoorbeeld: “Welke zetmethode haalt de jasmijn het best uit
mijn Chelchele?” Claude haalt mijn proefnotities, beschikbare methodes en
vergelijkbare brews op. Het antwoord bevat één passende methode, een uitleg
en een uitvoerbaar recept. Met “Open in Lets Brew” bekijk ik het voorstel en
kies ik of ik ermee wil zetten.

## Bouw deze functies

- list_beans en get_bean vinden bonen op naam of ID. Geef voorraadstatus,
  herkomst en streek, variëteit, proces, branding en branddatum terug voor
  zover die bekend zijn. Houd brandersnotities, eigen proefnotities en
  cupping-herkomst herkenbaar. Lees bestaande cupping-notities uit het
  huidige notitieveld en behoud de originele tekst.
- list_methods geeft ingeschakelde zetmethodes en gekoppelde apparatuur.
  Controleer welke onderdelen al worden gesynchroniseerd. Benoem ontbrekende
  gegevens, zodat de assistent zich op bekende apparatuur kan baseren.
- find_brews zoekt op boon, methode en molen. Geef gemeten dosis,
  watergewicht of opbrengst in de kop, tijd, smaak, doel en gebruikte
  maalstand terug waar die bekend zijn. Maak het verschil tussen gemeten
  waarden en geplande waarden expliciet in de velden. Begrens het resultaat.
- search_learn geeft relevante Learn-fragmenten terug met hoofdstuktitel
  en een link in de app. Hergebruik de bestaande hoofdstukinhoud.
- create_brew_draft valideert een voorstel met de gedeelde receptlogica.
  Het concept bevat methode, boon, smaakdoel, dosis, maalgraad, temperatuur,
  watergewicht of espresso-opbrengst, filter indien van toepassing en
  stappen. De tool geeft een accountgebonden link terug. De app toont eerst
  een preview. “Zet dit recept” opent dezelfde Pour Coach of Espresso
  Dial-in als een voorstel vanuit Home. Pas een keuze in de app kan een
  recept aan de bibliotheek toevoegen of een gezette brew registreren.

Laat de assistent dezelfde boon, methode, molen en vergelijkbare dosis en
opbrengst gebruiken als onderbouwing voor een exacte maalstand. Als die
metingen ontbreken, is een kwalitatieve startmaalgraad voldoende. Voor
filterstappen gebruik je verstreken tijd in seconden en cumulatief water in
gram. Bij espresso is het doelgewicht de opbrengst in de kop. Geef een
Switch-hybride of AeroPress-variant door waar het bestaande schema die
ondersteunt.

## Toegang en gegevens

Gebruik een remote MCP met Streamable HTTP op Cloudflare en volg de actuele
MCP-autorisatiespecificatie. Koppel de OAuth-toestemming aan een bestaand
Lets Brew-account. Scheid toestemming voor lezen van toestemming om een
concept te maken en maak de koppeling intrekbaar. Leid voor iedere tool het
account af uit de geverifieerde toestemming. Een conceptlink werkt alleen
voor de eigenaar na inloggen en hoort geen notities in de URL te bevatten.

De app werkt lokaal. De externe MCP ziet alleen gegevens die het account
daadwerkelijk heeft gesynchroniseerd. Maak synchronisatie-hiaten zichtbaar.
Laat toegang tot foto's, API-sleutels, accountbeheer, verwijderen van records
en automatisch publiceren buiten deze eerste versie.

## Oplevering

- Voeg een korte handleiding toe met lokaal starten, verbinden vanuit Claude,
  welke gegevens zichtbaar zijn en hoe je de toestemming intrekt.
- Test met twee accounts dat records en concepten alleen voor de eigenaar
  toegankelijk zijn. Test ingetrokken toestemming, ontbrekende
  synchronisatie, ongeldige recepten, conceptlinks en het openen van zowel
  een filterrecept als een espressorecept in Lets Brew. Controleer ook dat
  de bestaande Coffee Coach vanaf Home blijft werken.
- Open een reviewbare PR met de testresultaten en eventuele
  synchronisatiebeperkingen. Gebruik een lokale omgeving of preview voor
  de demonstratie. Productiedeploy en activering volgen na review.
