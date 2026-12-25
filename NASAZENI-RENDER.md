# Nasazení na Render (bezplatná varianta)

1. Nahrajte obsah této složky `sportatlas` do nového GitHub repozitáře.
2. Na Renderu zvolte New + > Blueprint, připojte repozitář a potvrďte `render.yaml`.
   Případně zvolte New + > Web Service, nastavte Root Directory na `sportatlas`,
   Build Command `npm install` a Start Command `npm start`.
3. Render použije proměnnou PORT automaticky; HOST je nastaven na 0.0.0.0.
4. Po dokončení nasazení otevřete přidělenou adresu `https://...onrender.com`.

Důležitá omezení bezplatného hostingu:
- Služba se po období nečinnosti uspí a první otevření může být pomalejší.
- Souborová statistika `var/visits.json` není na bezplatném instančním disku
  zaručeně trvalá; po restartu/nasazení může být ztracena.
- Současný kód používá veřejné externí zdroje pro tabulky a výsledky. Jejich
  dostupnost a limity nejsou hostingem garantovány.
- Před zveřejněním zkontrolujte licence a podmínky uvedené v `credits.html`.
