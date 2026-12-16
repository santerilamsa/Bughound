# BugHound

[![CI](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml/badge.svg)](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml)

Tekoälyagentit testaavat verkkokaupan kuin ihmistestaaja ja raportoivat löytämänsä bugit. Kauppaan on istutettu kahdeksan bugia, joten tiedetään tarkalleen, mitä pitäisi löytyä, ja jokaisesta ajosta voi mitata, kuinka monta bugia agentit löysivät, montako väärää hälytystä tuli ja mitä ajo maksoi.

![Hallintapaneelin Live-ajo-näkymä: jokaisen agentin työkalukutsut aikajanalla ja löydökset kortteina](docs/kuvat/live-ajo.png)

*Hallintapaneelin Live-ajo-näkymä esimerkkidatalla.*

## Tulokset

Ensimmäinen eval-ajo: Claude Haiku 5.5, yksi testaaja, kaikki kahdeksan bugia päällä.

| Vaikeus | Löytyi |
| --- | --- |
| Helppo | 3 / 3 |
| Keskitaso | 1 / 3 |
| Vaikea | 0 / 2 |
| **Yhteensä (recall)** | **4 / 8 (50 %)** |

| Mittari | Arvo |
| --- | --- |
| Precision (oikeita löydöksiä) | 5 / 8 (63 %) |
| Hinta | 0,08 $ |
| Kesto | 11,5 min |

Agentti löysi kaikki helpot bugit. Löytymättä jäivät alennuksiin, postinumeron tarkistukseen ja tilauksen summaan liittyvät bugit. Ajo tehtiin Claude-tilauksella (`--runner claude-code`), joten hinta on laskennallinen. Tallennettu ajo on kansiossa [`evals/results/`](evals/results/).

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

## Suunnittelupäätökset

* **Bugit lippujen takana.** Jokaisen bugin voi kytkeä päälle tai pois. E2E-testit ajetaan sekä puhdasta kauppaa että kaikkien bugien kauppaa vastaan, joten jokainen bugi on todistetusti näkyvissä selaimessa. Liput korvataan buildissa vakioilla, joten agentti ei voi lukea niitä sivun koodista.
* **Oma MCP-palvelin löydöksille.** Työkalujen kuvaukset ovat versioituja, ja jokainen löydös tallentaa kuvausversionsa. Näin voi mitata, miten työkalukuvausten muotoilu vaikuttaa löydettyjen bugien määrään.
* **Oma agenttisilmukka.** Kun silmukka on kirjoitettu itse eikä otettu valmiina SDK:sta, jokaisesta työkalukutsusta syntyy tapahtuma hallintapaneelin aikajanalle ja ajon hinta lasketaan joka kierrokselta.
* **Agentit eristetty.** Agentti näkee kaupan vain selaimen kautta. Se ajetaan repon ulkopuolella, koska repon dokumentaatio kertoo bugeista.

## Tekniikat

TypeScript (pnpm workspaces) · Next.js · Model Context Protocol · Playwright · Claude API · SQLite + Drizzle · Tailwind CSS + shadcn/ui · Vitest

## Käynnistys

Vaatii Node 24+ ja pnpm 12.

```sh
pnpm install
pnpm dev                                    # kauppa :3000, hallintapaneeli :3001
pnpm test && pnpm e2e                       # yksikkö- ja selaintestit
pnpm eval run --runner claude-code          # eval-ajo Claude-tilauksella
pnpm eval score                             # pisteyttää tallennetun ajon ilmaiseksi
```

Kaikki komennot ja asetukset: [tekninen kuvaus](docs/tekninen-kuvaus.md).

## Seuraavaksi

* Live-ajo-näkymä kytketään oikeisiin ajoihin (Server-Sent Events).
* Hallintapaneeliin tulevat näkymät aiemmille ajoille ja eval-tuloksille.
* Testaajille parempi kattavuus, jotta myös monivaiheiset bugit löytyvät.
* Työkalukuvausten eri versioiden vertailu evaleilla.

## Tekijä

[santerilamsa](https://github.com/santerilamsa)
