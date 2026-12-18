# BugHound

[![CI](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml/badge.svg)](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml)

Tekoälyagentit testaavat verkkokaupan kuin ihmistestaaja ja raportoivat löytämänsä bugit. Kauppaan on istutettu kahdeksan bugia, joten tiedetään tarkalleen, mitä pitäisi löytyä, ja jokaisesta ajosta voi mitata, kuinka monta bugia agentit löysivät, montako väärää hälytystä tuli ja mitä ajo maksoi.

![Hallintapaneelin Live-ajo-näkymä: jokaisen agentin työkalukutsut aikajanalla ja löydökset kortteina](docs/kuvat/live-ajo.png)

*Hallintapaneelin Live-ajo-näkymä esimerkkidatalla.*

## Tulokset

Neljä eval-ajoa 16.12.2026: Claude Haiku 5.5, promptit v3, enintään 80 kierrosta agenttia kohden. Kolmessa ajossa kaikki kahdeksan bugia olivat päällä, neljännessä ei yhtään.

| Ajo | Bugeja | Recall | Precision | Hinta | Kesto |
| --- | --- | --- | --- | --- | --- |
| 1 | 8 | 6 / 8 (75 %) | 7 / 15 (47 %) | 0,21 $ | 7,5 min |
| 2 | 8 | 8 / 8 (100 %) | 9 / 11 (82 %) | 0,24 $ | 13,4 min |
| 3 | 8 | 8 / 8 (100 %) | 8 / 10 (80 %) | 0,21 $ | 7,3 min |
| **Keskiarvo** | | **92 %** (± 14) | **70 %** (± 20) | **0,22 $** | **9,4 min** |
| Puhdas kauppa | 0 | – | 8 väärää hälytystä | 0,30 $ | 54 min |

Kahdessa ajossa kolmesta agentit löysivät kaikki bugit, myös molemmat vaikeat. Ajojen välinen hajonta on silti suuri, joten yksittäinen ajo ei kerro paljon. Puhtaassa kaupassa jokainen löydös on väärä hälytys: agentit raportoivat esimerkiksi tiukempia lomaketarkistuksia ja käytettävyyshuomioita bugeina. Keskiarvon perässä on keskihajonta prosenttiyksikköinä. Precision ja recall on laskettu raportoijan yhdistämistä löydöksistä.

## Miten se toimii

```mermaid
flowchart LR
  O[Orkestroija] --> P[Suunnittelija]
  O --> T[Testaajat]
  O --> R[Raportoija]
  T -- Playwright MCP --> S[Bugikauppa]
  P & T & R -- oma MCP-palvelin --> F[(Löydökset)]
  E[Evalit] -- vertaa oikeisiin bugeihin --> F
```

1. **Suunnittelija** käy kaupan läpi ja jakaa sen testialueisiin, kuten haku, ostoskori ja kassa.
2. **Testaajat** tutkivat alueita rinnakkain omissa selaimissaan ja tallentavat bugit toistovaiheineen.
3. **Raportoija** yhdistää saman bugin päällekkäiset löydökset.
4. **Evalit** vertaavat löydöksiä istutettuihin bugeihin ja laskevat recallin, precisionin ja hinnan.

## Ajon jälki

Jokainen ajo tallentaa agenttien jokaisen askeleen tiedostoon `trace.jsonl`: ajattelun, työkalukutsun parametreineen, tuloksen, keston ja hinnan, sekä kuvakaappaukset kansioon `screenshots/`. Ensimmäinen rivi kertoo, miten ajo tehtiin (malli, promptien ja työkalukuvausten versiot), joten ajoja voi verrata keskenään jälkikäteen. Tarkemmin: [tekninen kuvaus](docs/tekninen-kuvaus.md#ajon-jälki).

Hallintapaneelin sivu **Ajot** (`/ajot`, `pnpm dev` → http://localhost:3001/ajot) näyttää tallennetun ajon: agentit aikajanalla, jokaisen askeleen parametrit, tuloksen, keston, hinnan ja kuvakaappauksen sekä sen, mitä agentti kirjoitti ennen kutsua. Jokainen löydös on linkitetty askeleeseen, joka sen tallensi, ja merkitty oikeaksi, duplikaatiksi tai vääräksi hälytykseksi. Näin näkee, miksi agentti uskoi väärään hälytykseen.

## Suunnittelupäätökset

* **Bugit lippujen takana.** Jokaisen bugin voi kytkeä päälle tai pois. E2E-testit ajetaan sekä puhdasta kauppaa että kaikkien bugien kauppaa vastaan, joten jokainen bugi on todistetusti näkyvissä selaimessa. Liput korvataan buildissa vakioilla, joten agentti ei voi lukea niitä sivun koodista.
* **Oma MCP-palvelin löydöksille.** Työkalujen kuvaukset ovat versioituja, ja jokainen löydös tallentaa kuvausversionsa. Näin voi mitata, miten työkalukuvausten muotoilu vaikuttaa löydettyjen bugien määrään.
* **Oma agenttisilmukka.** Kun silmukka on kirjoitettu itse eikä otettu valmiina SDK:sta, jokaisesta työkalukutsusta syntyy tapahtuma hallintapaneelin aikajanalle ja ajon hinta lasketaan joka kierrokselta.
* **Agentit eristetty.** Agentti näkee kaupan vain selaimen kautta. Se ajetaan repon ulkopuolella, koska repon dokumentaatio kertoo bugeista.

## Tekniikat

TypeScript (pnpm workspaces) · Next.js · Model Context Protocol · Playwright · Claude API · SQLite + Drizzle · Tailwind CSS + shadcn/ui · Vitest
