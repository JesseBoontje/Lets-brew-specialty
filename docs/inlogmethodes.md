# Inloggen bij Lets Brew

De accountkaart in Settings biedt e-mailcodes, Google, Apple en passkeys. De
drie nieuwe knoppen worden actief zodra de Worker hun configuratie ziet.
Bestaande gebruikers kunnen vanuit een ingelogd account een extra methode
toevoegen. De app koppelt een provider-identiteit alleen vanuit die sessie,
of maakt een apart account aan via **Sign up**.

## Cloudflare

Pas `migrations/0003_auth_methods.sql` toe op de D1-database van de omgeving.
De migratie voegt tabellen toe voor gekoppelde identiteiten en tijdelijke
verzoeken. Productie gebruikt `https://letsbrew.djez.app` als origin. Stel
`AUTH_ORIGIN` expliciet in voor een andere HTTPS-omgeving.

| Methode | Configuratie |
| --- | --- |
| E-mail | Activeer Cloudflare Email Sending op een verzenddomein. Bind Email Sending als `EMAIL`, stel `AUTH_EMAIL_FROM` in op een afzender op dat domein en voeg een willekeurige `EMAIL_LOGIN_KEY` van ten minste 32 tekens toe als Worker-secret. |
| Google | Maak een OAuth-client van het type **Web application**. Voeg de exacte callback `https://letsbrew.djez.app/api/auth/methods/google/callback` toe. Stel `GOOGLE_CLIENT_ID` in en voeg `GOOGLE_CLIENT_SECRET` toe als Worker-secret. |
| Apple | Configureer een Services ID, verifieer het domein en registreer `https://letsbrew.djez.app/api/auth/methods/apple/callback` als Return URL. Stel `APPLE_CLIENT_ID` in op de Services ID en zet de ondertekende Apple-client-JWT in `APPLE_CLIENT_SECRET`. Roteer de JWT vóór zijn vervaldatum. |

Een Wrangler-configuratie voor een omgeving met Email Sending krijgt deze
optionele binding op het bijbehorende omgevingsniveau.

```json
"send_email": [{ "name": "EMAIL" }]
```

Gebruik de Cloudflare-omgeving om secrets in te voeren. Houd waarden buiten
Git en de overdrachtsdocumenten.

## Controle

Open `/api/auth/methods` op de juiste origin om te zien welke methodes actief
zijn. Test e-mail met een eigen inbox. Test Google en Apple met een eigen
testaccount. Controleer bij iedere methode sign-up, opnieuw inloggen en het
koppelen vanuit een bestaand passkey-account. Test Apple ook vanuit de
geïnstalleerde iPhone-webapp, omdat Apple terugkeert via een browser-POST.

- [Cloudflare Email Sending voor Workers](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)
- [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
- [Sign in with Apple voor het web](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web)
