# Ruční úpravy Sportovního atlasu

## Spuštění

Otevřete složku `sportatlas` v editoru, například Visual Studio Code. Pro spuštění ve Windows použijte `spustit.cmd`. Potřebujete Node.js 20 nebo novější. Stránka běží na http://localhost:4173. Po změně dat obnovte stránku pomocí Ctrl+F5. Po změně serverových souborů ukončete server klávesami Ctrl+C a spusťte jej znovu.

## Oprava konkrétního klubu

Nejjednodušší je soubor `club-overrides.json`. Obsahuje opravy podle ID klubu. ID profesionálních klubů najdete v `data.js`, amatérské záznamy v `facr-clubs.json` a `football-map.json`. ID zjistíte po výběru klubu v konzoli prohlížeče (F12) příkazem `document.querySelector('#detail').dataset.clubId`.

Soubor musí obsahovat platný JSON. Například

```json
{
  "club-0": {
    "website": "https://sparta.cz",
    "ticketPortal": "https://sparta.cz/cs/vstupenky"
  }
}
```

Podporovaná pole

- `name`, `city`, `venue`, `website` upraví název, město, stadion a web.
- `ticketPortal` nastaví odkaz na oficiální prodej klubu.
- `logo` má podobu `{"url":"https://…","page":"https://…"}`. Používejte logo s oprávněním k použití a odkaz na jeho zdroj.
- `location` má podobu `{"coord":[14.416122,50.099716],"label":"Stadion Sparty na Letné","source":"https://www.wikidata.org/wiki/Q60103"}`. Souřadnice jsou v pořadí zeměpisná délka, šířka. U neověřené polohy přidejte `"approximate":true`.
- `facrId` a `league` propojí klub s ověřeným týmem a soutěží FAČR. Použijte ID ve tvaru `facr-…` ze zápisu a UUID soutěže z `facr-catalog.json`. Nastavujte je pouze po ověření konkrétního týmu v tabulce.

Před úpravou si soubor zazálohujte. Čárky oddělují položky, za poslední položkou čárka není. Poškozený JSON může zabránit načtení mapy.

## Vzhled a funkce

- `index.html` obsahuje hlavičku a základní rozložení.
- `style.css` obsahuje barvy, velikosti a vzhled oken.
- `app.js` řídí mapu, filtry, detail klubu, zvuk a rozcestník.
- `server.mjs` spouští server a obsluhuje požadavky.
- `facr.mjs`, `official.mjs`, `regional.mjs`, `europe.mjs` načítají výsledky. Výsledky upravujte ve zdroji, případně opravte načítání. Zobrazovaná data se pravidelně obnovují.
- `ticket-portals.json` obsahuje odkazy na klubové prodejní stránky podle ID.
- `analytics.mjs` ukládá návštěvnost do `var/visits.json`.

Před veřejným nasazením zálohujte data, ověřte práva k fotografiím a logům a podmínky zdrojů. Pro veřejný provoz je potřeba hosting s Node.js a trvalým zapisovatelným úložištěm pro statistiky.
