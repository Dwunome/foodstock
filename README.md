# Foodstock

Matlager för hemmet: skanna varor, ange bäst före-datum och se vad som snart går ut.

## Starta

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
2. `js/line-reader.js` läser raden med ett litet neuralt nätverk (`js/line-model.js`), tränat på prickat och vanligt tryck.
3. `js/parse-date.js` tolkar datumet, hoppar över packdatum (`PKG`, `PROD`, `MFG`) och kontrollerar att det är rimligt.

Flera bilder måste ge samma svar. Kan ett datum läsas på flera sätt får användaren välja.
Träna om nätverket med `python3 tools/train_reader.py`.

## Plan

1. Varor, platser, kategorier, bäst före-datum, streckkodsskanning och Excel-export (klart)
2. Läsa bäst före-datum med kameran (klart)
3. Delat lager i Google Sheets (klart)
4. Påminnelser per vara i Google Kalender (klart)
