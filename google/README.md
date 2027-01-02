# Delat lager och notiser med Google

Görs en gång, på en dator, av en av er. Använd ett privat Google-konto. Räkna med 10–15 minuter.

**Vill du ha bilder?** Se [bildguiden](https://dwunome.github.io/foodstock/guide/). Där finns ringar runt allt du ska klicka på.

## 1. Skapa arket

**Har du fått en länk till ett färdigt ark?** Öppna den, klicka på **Skapa en kopia** och gå till steg 2. ([Med bilder](https://dwunome.github.io/foodstock/guide/kopia.html).)

Annars:

1. Öppna https://sheets.new och döp arket till **Foodstock**.
2. Välj **Tillägg > Apps Script**.
3. Ta bort det som står i `Code.gs` och klistra in allt från [Code.gs](Code.gs) (knappen **Copy raw file** på GitHub).
4. Spara med Ctrl+S, gå tillbaka till arket och ladda om sidan.

## 2. Installera

1. Vänta några sekunder tills menyn **Foodstock** syns i arket. Välj **1. Installera**.
2. Google ber om behörighet. Välj ditt konto. Google varnar för att appen inte är verifierad, eftersom det är ditt eget skript.
   Klicka på **Avancerat**, gå vidare till projektet och godkänn.
3. Händer inget mer: välj **1. Installera** en gång till.

Nu finns fliken **Lager** i arket och kalendern **Foodstock** i Google Kalender.

## 3. Publicera skriptet

1. Välj **Tillägg > Apps Script**, och sedan **Implementera > Ny implementering**.
2. Klicka på kugghjulet och välj **Webbapp**.
3. Kör som: **Jag**. Vem har åtkomst: **Alla** (inte "Alla med ett Google-konto").
4. Klicka på **Implementera** och kopiera webbappens URL, den som slutar på `/exec`.

"Alla" betyder att adressen går att nå utan inloggning, men skriptet svarar bara den som har den hemliga nyckeln.

## 4. Anslut telefonerna

1. Gå tillbaka till arket, välj **Foodstock > 2. Anslut appen** och klistra in URL:en.
2. Skanna QR-koden med varje telefons kamera, öppna länken i Chrome och tryck **Anslut**.

Fler telefoner kan anslutas senare: tryck **Dela** i en telefon som redan är ansluten.
Länken och QR-koden fungerar som en nyckel till lagret. Dela dem bara med varandra.

## 5. Slå på notiserna

Den som skapade arket får notiserna automatiskt om Google Kalender finns i telefonen och får visa notiser.

För den andra personen:

1. Öppna https://calendar.google.com på datorn, peka på kalendern **Foodstock** och välj **⋮ > Inställningar och delning**.
2. Lägg till personen under **Dela med specifika personer eller grupper**.
3. Personen öppnar länken i mejlet och lägger till kalendern.
4. Personen öppnar kalenderns inställningar på datorn och lägger till en avisering på **0 minuter** under **Aviseringar om händelser**.

Notiserna kommer klockan 09.00. Flera varor samma dag samlas i en notis. Läggs en vara in för sent för sin
påminnelse kommer den nästa gång klockan blir 09.00, om varan inte har gått ut då.

## Bra att veta

- Ni kan ändra direkt i arket. Skriv datum som `2027-01-31` och notis som antal dagar, till exempel `7`, eller `30, 7`
  för flera notiser. Kalendern uppdateras när någon av er ändrar något i appen, annars en gång per dygn.
- Flytta eller byt inte namn på de första nio kolumnerna. Egna kolumner går bra till höger om dem.
- Om `Code.gs` uppdateras: klistra in den nya koden, välj **Implementera > Hantera implementeringar**, redigera och välj
  **Ny version**. Då behålls adressen.

## Göra ett färdigt ark åt någon annan

Med bilder: [gör ett färdigt ark](https://dwunome.github.io/foodstock/guide/mall.html).

1. Skapa ett **nytt** ark enligt steg 1, men installera det inte. Använd inte ert eget ark, för då följer era varor med.
2. Klicka på **Dela** och välj **Alla som har länken** och **Läsare** under Allmän åtkomst.
3. Kopiera arkets adress och byt ut allt från och med `/edit` mot `/copy`. Den länken skickar du.
