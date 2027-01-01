# Foodstock

Matlager för hemmet: skanna varor, ange bäst före-datum och se vad som snart går ut.

## Starta

    npm start        # http://localhost:8080
    npm test

Inga beroenden och inget byggsteg, bara Node för testerna och Python för den lokala servern.
Kameran kräver `https` (eller `localhost`) och Chrome på Android.

## Lagring

Lagret sparas i webbläsaren på telefonen och delas inte än. Rensas webbplatsens data försvinner lagret.
Streckkoder som appen inte känner igen skickas till Open Food Facts för att hämta varans namn.

## Plan

1. Varor, platser, kategorier, bäst före-datum, streckkodsskanning och Excel-export (klart)
2. Delat lager i Google Sheets
3. Läsa bäst före-datum med kameran
4. Påminnelser per vara
