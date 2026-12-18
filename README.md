# BugHound

[![CI](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml/badge.svg)](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml)

**Tekoälyagentit testaavat verkkokauppaa kuin ihmistestaajat ja raportoivat löytämänsä bugit.**

Kauppaan on istutettu tahallaan kahdeksan bugia. Koska oikeat vastaukset tiedetään, jokaisesta ajosta voidaan mitata kolme asiaa:

- **Montako bugia agentit löysivät** (recall)
- **Montako raporteista oli oikeita bugeja** eikä vääriä hälytyksiä (precision)
- **Paljonko ajo maksoi**

![Hallintapaneeli: jokaisen agentin toiminta aikajanalla ja löydetyt bugit kortteina](docs/kuvat/live-ajo.png)

*Hallintapaneelin Live-ajo-näkymä esimerkkidatalla.*

## Tulokset

Kolme ajoa, joissa kaikki kahdeksan bugia olivat päällä (Claude Haiku 5.5, 16.12.2026):

| | Löydetyt bugit | Oikeita raportteja | Hinta | Kesto |
| --- | --- | --- | --- | --- |
| **Keskiarvo** | **92 %** | **70 %** | **0,22 $** | **9 min** |
| Paras ajo | 8 / 8 | 82 % | 0,24 $ | 13 min |
| Heikoin ajo | 6 / 8 | 47 % | 0,21 $ | 8 min |

- Agentit löysivät kahdessa ajossa kolmesta **kaikki bugit**, myös vaikeimmat.
- Heikkous on **väärät hälytykset**: kaupassa, jossa ei ole yhtään bugia, agentit raportoivat silti 8 "bugia", esimerkiksi käytettävyyshuomioita.
- Tulokset vaihtelevat paljon ajosta toiseen, joten **yksi ajo ei riitä mittaukseksi**.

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

1. **Suunnittelija** käy kaupan läpi ja jakaa sen testialueisiin: haku, ostoskori, kassa.
2. **Testaajat** tutkivat alueita rinnakkain omissa selaimissaan ja kirjaavat bugit toisto-ohjeineen.
3. **Raportoija** yhdistää saman bugin päällekkäiset raportit.
4. **Evalit** vertaavat raportteja oikeisiin bugeihin ja laskevat tuloksen.

## Mikä tässä on erityistä

- **Mitataan, ei arvata.** Agentin laatua ei arvioida demon perusteella, vaan toistettavasti tunnettua oikeaa vastausta vastaan.
- **Jokainen askel tallentuu.** Jokainen agentin klikkaus, kesto ja hinta tallentuu, joten virheen syyn näkee jälkikäteen, ja kaksi ajoa voi verrata rinnakkain.
- **Huijaaminen on estetty.** Agentti näkee kaupan vain selaimen kautta. Bugit päätetään palvelimella, joten niitä ei voi päätellä sivun koodista, ja testi valvoo tätä.
- **Tutkimuskysymys.** Agentit kirjaavat bugit oman MCP-palvelimen kautta, ja sen työkalukuvaukset on versioitu. Näin voi mitata, **miten työkalujen kuvausteksti vaikuttaa agenttien tuloksiin**. Tästä tulee opinnäytetyöni aihe.

## Tekniikat

TypeScript · Next.js · Model Context Protocol (MCP) · Playwright · Claude API · SQLite + Drizzle · Tailwind CSS + shadcn/ui · Vitest · GitHub Actions

Tarkempi rakenne, istutetut bugit ja eval-ajojen komennot: [tekninen kuvaus](docs/tekninen-kuvaus.md).
