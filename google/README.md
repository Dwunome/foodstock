# Delat lager och notiser med Google

Görs en gång, på en dator, av en av er. Använd ett privat Google-konto. Räkna med en kvart.

## 1. Skapa arket

1. Öppna https://sheets.new och döp arket till **Foodstock**.
2. Välj **Tillägg > Apps Script**.
3. Ta bort det som står i `Code.gs` och klistra in allt från [Code.gs](Code.gs) (knappen **Copy raw file** på GitHub).
4. Spara med Ctrl+S.

## 2. Kör installationen

1. Välj funktionen **setup** i listan ovanför koden och klicka på **Kör**.
2. Klicka på **Granska behörigheter** och välj ditt konto.
3. Google varnar för att appen inte är verifierad, eftersom det är ditt eget skript. Klicka på **Avancerat**, gå vidare till projektet och godkänn.

Nu finns fliken **Lager** i arket och kalendern **Foodstock** i Google Kalender.

## 3. Publicera skriptet

1. Välj **Implementera > Ny implementering**.
2. Klicka på kugghjulet och välj **Webbapp**.
3. Kör som: **Jag**. Vem har åtkomst: **Alla** (inte "Alla med ett Google-konto").
4. Klicka på **Implementera** och kopiera webbappens URL, den som slutar på `/exec`.

"Alla" betyder att adressen går att nå utan inloggning, men skriptet svarar bara den som har den hemliga nyckeln.

## 4. Anslut telefonerna

1. Ladda om arket. Efter några sekunder syns menyn **Foodstock**. Välj **Anslut appen**.
2. Klistra in URL:en, öppna länken och tryck **Anslut**.
3. Tryck **Dela** i appen på datorn. Skanna QR-koden med varje telefons kamera, öppna länken i Chrome och tryck **Anslut**.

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
