# BugHound

Moniagenttinen QA-laboratorio: joukko tekoälyagentteja tutkii verkkosovellusta, etsii bugit ja raportoi ne. Tavoite: mitata, kuinka hyvin agentit löytävät bugeja, ja selvittää, miten MCP-työkalujen suunnittelu vaikuttaa tuloksiin.

## Arkkitehtuuri

* `apps/bugikauppa` – Testattava demokauppa. Jokainen istutettu bugi on lipun takana tiedostossa `bugs.config.ts` (esim. `BUG_DISCOUNT_STACKS`). Kun kaikki liput ovat pois päältä, sovelluksen on oltava täysin virheetön.
* `apps/dashboard` – Hallintapaneeli: ajon käynnistys, agenttien seuraaminen livenä, löydökset ja eval-tulokset.
* `packages/orchestrator` – Pilkkoo ajon töiksi ja laittaa ne tehtäväjonoon (workerit, uudelleenyritykset, dead letter queue).
* `packages/agents` – Suunnittelija (kirjoittaa testisuunnitelman), Testaajat (ajetaan rinnakkain Playwright MCP:n kautta), Raportoija (poistaa päällekkäisyydet ja tiivistää).
* `packages/findings-mcp` – Oma MCP-palvelin. Työkalut: `create_finding`, `list_findings`, `get_test_plan`, `save_test_plan`.
* `evals/` – Eval-ajuri: kytkee bugiliput päälle, ajaa BugHoundin, vertaa löydöksiä oikeisiin vastauksiin ja laskee recallin, precisionin ja kustannuksen.

## Tekniikat

TypeScript-monorepo (pnpm workspaces). Next.js molemmissa sovelluksissa. Paikallisesti SQLite (Drizzlen kautta). Agentit käyttävät Claude API:a ja MCP TypeScript SDK:ta. Testit Vitestillä ja Playwrightilla.

## Frontendit

* **Bugikauppa** on tavallinen pieni verkkokauppa: pidä se yksinkertaisena (pelkkä CSS, ei UI-kirjastoa). Semanttinen HTML ja selkeät saavutettavat nimet, koska agentit lukevat sivua saavutettavuuspuun kautta. Ulkoasun viimeistely tehdään vasta, kun toiminnot ja e2e-testit ovat valmiit.
* **Hallintapaneeli** Tekniikat: Next.js App Router + TypeScript, Tailwind CSS + shadcn/ui, Recharts eval-kaavioihin.
* Hallintapaneelin näkymät (4):
  1. **Ajot** – lista aiemmista ajoista (päivämäärä, löydökset, hinta) ja nappi "Uusi ajo".
  2. **Uusi ajo** – valitaan testattava osoite, päällä olevat bugiliput ja agenttien määrä.
  3. **Live-ajo** – demon tärkein näkymä: jokaisen agentin työkalukutsut aikajanana reaaliajassa, löydökset ilmestyvät kortteina, mukana Playwrightin kuvakaappaukset. README:n demo-GIF otetaan tästä.
  4. **Evalit** – recall, precision ja kustannus ajoittain kaavioina, jotta näkee, paransiko muutos tuloksia.
* Live-päivitys: hallintapaneeli seuraa ajon jälkeä (`trace.jsonl`) ja lähettää tapahtumat ("agentti klikkasi", "löydös tallennettu") Server-Sent Eventseinä, ja frontend kuuntelee niitä. SSE eikä WebSocket, koska data kulkee vain palvelimelta selaimeen.
* Hallintapaneeli tehdään vasta, kun agentit toimivat (vaihe 7), jotta tiedetään, mitä dataa oikeasti näytetään. Aloitetaan Live-ajo-näkymästä mock-datalla ja kytketään se sitten oikeaan SSE-virtaan.
* Käytä Playwright MCP:tä hallintapaneelin kuvakaappauksiin ja ulkoasun korjaamiseen.

## Säännöt

* Rakenna pienissä askelissa; jokainen askel päättyy läpi meneviin testeihin ja committiin.
* Jokainen feature ja fix omaan haaraansa (`feat/…`, `fix/…`, `docs/…`, `ci/…`) ja PR:llä mainiin. CI:n pitää mennä läpi ennen mergeä.
* Agentit saavat koskea testattavaan sovellukseen vain MCP-työkalujen kautta – ei koskaan suoraa tietokantayhteyttä.
* `findings-mcp`:n työkalukuvaukset ovat osa tutkimusta: pidä ne yhdessä tiedostossa ja versioi muutokset.
* Älä koskaan commitoi salaisuuksia. API-avaimet ovat tiedostossa `.env` (gitignoroitu).
* Bugit eivät saa koskaan vuotaa agenttien prompteihin tai työkalukuvauksiin (se pilaisi evalit).
* Kirjoita README-osiot sitä mukaa kuin ominaisuuksia valmistuu.
* Kieli: dokumentaatio (README, CLAUDE.md) ja käyttöliittymän tekstit suomeksi; koodi ja koodikommentit englanniksi.

## Komennot

* `pnpm dev` – käynnistää kaiken paikallisesti
* `pnpm test` – yksikkö- ja integraatiotestit (Vitest)
* `pnpm e2e` – Bugikaupan selaintestit (Playwright): puhdas kauppa portissa 4100, kaikki bugit päällä portissa 4101
* `pnpm typecheck` – tyyppitarkistus kaikille paketeille
* `pnpm eval run` – täysi eval-ajo Bugikauppaa vastaan (maksaa API-kutsuja); `pnpm eval score` pisteyttää tallennetun ajon ilmaiseksi; `--runner claude-code` ajaa agentit Claude-tilauksella
