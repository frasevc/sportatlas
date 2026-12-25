# Sportovní atlas Česka

**Ruční opravy** najdete v souboru [UPRAVY.md](UPRAVY.md). Pro opravy jednotlivých klubů použijte `club-overrides.json`.

Nový rozcestník umožňuje filtrovat soutěže podle úrovně, sportu, kraje a okresu. Klubové profily doplňují dostupná data z veřejných profilů Sportmap. Zápasy a tabulky se načítají z dostupných zdrojů, při chybě přístupu se zobrazí informace o nedostupnosti. U některých amatérských klubů chybí ověřená vazba na soutěž. Rozcestník nabízí hledání soutěže podle údaje z profilu.

Soubor `ticket-portals.json` obsahuje klubové stránky vstupenek. Odkaz může vést na prodejní nebo informační stránku klubu. Dostupnost vstupenek na konkrétní utkání se může měnit.

Webová mapa stadionů a fotbalových hřišť s nakloněným pohledem, výsledky a odkazy na soutěže.

## Spuštění

Server vyžaduje Node.js 20 nebo novější. Ve Windows spusťte `spustit.cmd`, případně ve složce spusťte `node --use-system-ca server.mjs` a otevřete http://localhost:4173. Závislosti jsou součástí balíčku.

Pro veřejný přístup nasaďte server s Node.js a připojením k internetu. Nastavte `HOST` a `PORT` podle hostingu. Návštěvník potřebuje pouze prohlížeč.

## Ovládání

- Pravým tlačítkem tažením otáčíte a nakláníte mapu. Ozubené kolo otevírá nastavení citlivosti, uložené v prohlížeči.
- Fotbal FAČR otevře rozcestník soutěží podle oblasti a kategorie. Výběrem soutěže lze zobrazit dostupnou tabulku a kluby.
- Fotbalová hřiště z OpenStreetMap se zobrazují při přiblížení. Prázdný kroužek u klubu znamená orientační polohu. Přiřazení podle vzdálenosti od sídla nemusí odpovídat domácímu hřišti.
- Detail klubu ukazuje dostupné poslední a příští zápasy včetně ligové fáze evropských soutěží UEFA. Odkaz na lístky se ukáže, pokud lze pro konkrétní utkání dohledat oficiální prodej. Prodej na příští domácí zápas se zobrazuje samostatně.
- Návštěvnost otevře stránku s aktivními relacemi, unikátními návštěvníky za den, sedm dní a celkem a s nejnavštěvovanějšími kluby. Kontakt otevře e-mail sportovniatlas@seznam.cz.

## Pokrytí a omezení

Rozcestník obsahuje soutěže z veřejného přehledu FAČR pro ročník 2026. Mapový podklad obsahuje 7 432 fotbalových hřišť a 1 650 klubových záznamů z databáze Fotbal v okolí. Klubové záznamy vycházejí z rejstříku a mohou zahrnovat neaktivní spolky. Jde o neúplné pokrytí všech aktivních klubů. Řada vazeb mezi klubem a hřištěm je pouze odhadovaná. U části klubů poskytují Wikidata polohu, web a licencovanou fotografii stadionu.

FAČR při ověřování po části požadavků přesměrovávala detaily na ověření přístupu. Rozpisy a tabulky z tohoto zdroje se proto nemusejí načíst. Aplikace nabízí oficiální odkazy a nedostupná skóre nevymýšlí. Dostupné profesionální, MSFL a vybrané jihočeské soutěže mají samostatné zdroje. Výsledky UEFA pocházejí z publikovaných přehledů ligové fáze, které se kontrolují přibližně po deseti minutách. Pokrytí vyřazovacích fází a kvalifikace vyžaduje další zdroje. Údaje z domácích soutěží se kontrolují přibližně po 15 sekundách podle dostupnosti zdroje.

## Multisportovní adresář

Katalog sportů je veden v `sports.json`. Kluby a tělovýchovné jednoty se pravidelně synchronizují z veřejného adresáře ČUS do `multisport-clubs.json`; stav synchronizace a pokrytí jednotlivých sportů je v `multisport-meta.json`. Jeden klub může být zařazen do více sportů. Poloha odvozená z adresy obce je pouze orientační a nesmí být zaměňována za přesné umístění sportoviště.

Sportoviště se importují z OpenStreetMap do `sport-facilities.json`. Typ a sport se určují podle explicitních značek `sport=*` a specializovaného typu zařízení. Nejednoznačné objekty zůstávají nezařazené; aplikace jejich sport nehádá. V detailu sportoviště lze zobrazit ortofoto ČÚZK, ale samotné zobrazení snímku neznamená, že objekt byl letecky ověřen. Stav letecké kontroly je evidován samostatně.

## Návštěvnost

Server ukládá statistiky do `var/visits.json`. Tento adresář musí být na hostingu zapisovatelný a trvalý. Prohlížeč si ukládá náhodný identifikátor pro rozlišení návštěvníků. Server ukládá jeho hash, souhrny návštěv a počty otevření klubů. Aktivní relace se počítají po dobu 90 sekund od posledního signálu. Statistiky jsou veřejně dostupné na `/navstevnost.html`. Pro více instancí serveru je potřeba společné úložiště.

## Zdroje

Podklady a licence jsou uvedeny v `credits.html`. Odvozená databáze `football-map.json` je poskytována pod ODbL 1.0. Před veřejným nasazením ověřte podmínky používání sportovních dat a fotografií. Zvuk je ilustrační a zapíná se ručně. Přesné architektonické modely všech stadionů nejsou k dispozici.
