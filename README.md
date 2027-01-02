# Foodstock

Matlager för hemmet: skanna varor, ange bäst före-datum och se vad som snart går ut.

## Öppna appen

**https://dwunome.github.io/foodstock/**

1. Öppna adressen i **Chrome** på en Android-telefon.
2. Tryck på **⋮** och välj **Lägg till på startskärmen** eller **Installera app**.
3. Starta sedan **Foodstock** från hemskärmen. Inget konto behövs.

Ska ni vara flera om samma lager, eller vill du ha notiser: följ [bildguiden](https://dwunome.github.io/foodstock/guide/) eller [textguiden](google/README.md).
Är lagret redan delat: tryck på **Dela** i en ansluten telefon och skanna QR-koden med den nya telefonens kamera.

## För utvecklare

    npm start        # http://localhost:8080
    npm test

Inga beroenden och inget byggsteg, bara Node för testerna och Python för den lokala servern.
Kameran kräver `https` (eller `localhost`) och Chrome på Android.

## Lagring

Lagret sparas i telefonen och fungerar utan internet. Ansluts ett Google-ark delas lagret mellan flera telefoner,
och påminnelser läggs i Google Kalender. Se [google/README.md](google/README.md).
Streckkoder som appen inte känner igen skickas till Open Food Facts för att hämta varans namn.

## Datumläsning

Körs i telefonen, så inga bilder skickas någonstans.

1. `js/text-lines.js` tar bort skuggor och reflexer, hittar textraderna och rätar upp dem.
2. `js/line-reader.js` läser raden med ett litet neuralt nätverk (`js/line-model.js`), tränat på prickat och vanligt tryck, även på blank metall.
3. `js/parse-date.js` tolkar datumet, hoppar över packdatum (`PKG`, `PROD`, `MFG`) och kontrollerar att det är rimligt.

Flera bilder måste ge samma svar. Kan ett datum läsas på flera sätt får användaren välja.
Träna om nätverket med `python3 tools/train_reader.py`. Träningen kan även använda riktiga foton, se början av filen.

Nätverket är tränat på genererade rader och på foton ur datasetet [ExpDate](https://felizang.github.io/expdate/) (Products-Real, KIST): A. C. Seker och S. C. Ahn, "A generalized framework for recognition of expiration dates on product packages using fully convolutional networks", Expert Systems with Applications 203, 117310, 2022. Fotona är beskurna och bearbetade före träningen och finns inte i det här repot.

## Plan

1. Varor, platser, kategorier, bäst före-datum, streckkodsskanning och Excel-export (klart)
2. Läsa bäst före-datum med kameran (klart)
3. Delat lager i Google Sheets (klart)
4. Påminnelser per vara i Google Kalender (klart)
