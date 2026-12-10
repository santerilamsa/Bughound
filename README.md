# BugHound

[![CI](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml/badge.svg)](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml)

Joukko tekoälyagentteja tutkii verkkosovellusta, etsii bugit ja raportoi ne – ja evalit mittaavat, kuinka hyvin ne siinä onnistuvat.

> **Tila:** varhainen kehitysvaihe. Testattava demokauppa (Bugikauppa) toimii ja on katettu yksikkö- ja e2e-testeillä. Löydösten MCP-palvelin on valmis; agentit ja evalit ovat seuraavaksi vuorossa.

<!-- Demo: lisää GIF heti, kun agentti löytää ensimmäisen bugin (vaihe 4). Tärkein osio. -->

<!-- Tulokset: pieni eval-taulukko vaiheen 5 jälkeen (löydetyt bugit, väärät positiiviset, hinta per ajo). Vain oikeita lukuja. -->

## Arkkitehtuuri (suunniteltu)

```mermaid
flowchart LR
  O[Orkestroija<br>tehtäväjono] --> P[Suunnittelija]
  O --> T[Testaajat]
  O --> R[Raportoija]
  T -- Playwright MCP --> S[Bugikauppa<br>demokauppa]
  P & T & R -- findings MCP --> F[(Löydökset ja<br>testisuunnitelmat)]
  E[Evalit] -- bugiliput päälle/pois --> S
  E -- vertaa totuuteen --> F
```

Suunnittelija kirjoittaa testisuunnitelman, testaajat tutkivat kauppaa rinnakkain selaimella ja raportoija yhdistää päällekkäiset löydökset. Agentit käsittelevät testattavaa sovellusta vain MCP-työkalujen kautta.

## Löydösten MCP-palvelin

`packages/findings-mcp` on agenttien yhteinen muisti: suunnittelija tallentaa testisuunnitelman, testaajat hakevat oman alueensa ja raportoivat bugit.

| Työkalu | Mitä tekee |
| --- | --- |
| `save_test_plan` | Tallentaa ajon testisuunnitelman alueineen |
| `get_test_plan` | Hakee koko suunnitelman tai yhden alueen |
| `create_finding` | Tallentaa bugin: vakavuus, osoite, toistovaiheet, odotettu ja todellinen tulos |
| `list_findings` | Listaa ajon löydökset, jotta samaa bugia ei raportoida kahdesti |

Orkestroija käynnistää jokaiselle agentille oman palvelinprosessin (stdio) ja antaa ajon ja agentin tunnisteen ympäristömuuttujina, joten agentti ei voi kirjoittaa toisen ajon tietoihin. Prosessit jakavat saman SQLite-tiedoston. Työkalukuvaukset ovat yhdessä tiedostossa (`src/descriptions.ts`) ja versioitu: jokainen löydös tallentaa, millä kuvausversiolla se tehtiin, jotta evaleissa voi verrata versioita.

## Tekniikat

TypeScript (pnpm workspaces) · Next.js · MCP SDK · Playwright · Claude API · SQLite + Drizzle

## Käynnistys

Vaatii Node 24+ ja pnpm 12.

```sh
git clone https://github.com/santerilamsa/Bughound.git
cd Bughound
pnpm install
pnpm dev    # kauppa: http://localhost:3000, hallintapaneeli: http://localhost:3001
pnpm test   # yksikkötestit (Vitest)
pnpm e2e    # selaintestit (Playwright); ensimmäisellä kerralla: pnpm --filter @bughound/bugikauppa exec playwright install chromium
```

<!-- Suunnittelupäätökset: 3–4 kohtaa, kun on jotain opittavaa (miksi oma MCP-palvelin, miten työkalukuvaukset vaikuttivat tuloksiin). -->

<!-- Tiekartta ja tekijä: seuraavat askeleet, nimi, LinkedIn-linkki. -->
