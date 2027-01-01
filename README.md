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

Körs i telefonen, så inga bilder skickas någonstans. `js/text-lines.js` jämnar ut ljuset och hittar textraderna.
Siffror läses av en liten egen modell (`js/digits.js`) som är tränad på prickat tryck med `tools/train_digits.py`.
Tesseract (`vendor/tesseract`) läser månadsnamn och annat tryck. Är de oense godkänns inget datum.
Första gången laddas cirka 7 MB ner. Kan ett datum läsas på flera sätt får användaren välja.

## Plan

1. Varor, platser, kategorier, bäst före-datum, streckkodsskanning och Excel-export (klart)
2. Läsa bäst före-datum med kameran (klart)
3. Delat lager i Google Sheets (klart)
4. Påminnelser per vara i Google Kalender (klart)
