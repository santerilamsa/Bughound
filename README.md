# BugHound

[![CI](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml/badge.svg)](https://github.com/santerilamsa/Bughound/actions/workflows/ci.yml)

**Tekoälyagentit testaavat verkkokauppaa kuin ihmistestaajat ja raportoivat löytämänsä bugit.**

Kauppaan on istutettu tahallaan kahdeksan bugia. Koska oikeat vastaukset tiedetään, jokaisesta ajosta voidaan mitata kolme asiaa:

- **Montako bugia agentit löysivät** (recall)
- **Montako raporteista oli oikeita bugeja** eikä vääriä hälytyksiä (precision)
- **Paljonko ajo maksoi**

![Live-ajo: agenttien työkalukutsut kasvavat aikajanalle ja löydetyt bugit ilmestyvät kortteina](docs/kuvat/live-ajo.gif)

*Oikea ajo (Claude Haiku 5.5, 19.12.2026) toistettuna hallintapaneelin Live-ajo-näkymässä 25 kertaa nopeampana. Jokaisella agentilla on oma kaistansa, ja punainen salmiakki on tallennettu bugi.*

## Tulokset

Kolme ajoa, joissa kaikki kahdeksan bugia olivat päällä (Claude Haiku 5.5, oletuskuvaukset v2, 19.12.2026):

| | Löydetyt bugit | Oikeita raportteja | Hinta | Kesto |
| --- | --- | --- | --- | --- |
| **Keskiarvo** | **100 %** | **63 %** | **0,35 $** | **10 min** |
| Paras ajo | 8 / 8 | 75 % | 0,43 $ | 11 min |
| Heikoin ajo | 8 / 8 | 56 % | 0,22 $ | 8 min |

Hinnat ovat laskennallisia, koska ajot tehtiin Claude-tilauksella.

- Agentit löysivät **kaikki bugit jokaisessa ajossa**, myös vaikeimmat.
- Heikkous on **väärät hälytykset**: 2–6 raporttia ajoa kohden ei ollut oikea bugi, vaan esimerkiksi käytettävyyshuomio.
- Tulokset vaihtelevat ajosta toiseen, joten **yksi ajo ei riitä mittaukseksi**.

![Ajojen katselin: agenttien työkalukutsut aikajanalla, valitun askeleen tiedot ja löydetyt bugit](docs/kuvat/ajon-jalki.png)

*Paras ajo hallintapaneelin katselimessa: jokainen löydös on linkitetty agentin askeleeseen, jossa se raportoitiin.*

### Koe: työkalukuvausten sanamuoto

Kuvausten versio v3 vaatii löydökseltä näyttöä: bugi pitää toistaa kahdesti. Kolme ajoa kummallakin versiolla ([taulukko](docs/tekninen-kuvaus.md#evalit)):

- v3 puolitti väärät hälytykset (4,3 → 2,0 ajoa kohden) ja nosti oikeiden raporttien osuuden 63 %:sta 74 %:iin.
- Mutta löydetyt bugit laskivat 100 %:sta 92 %:iin: v3 jätti kahdesti löytämättä vaikean bugin `BUG_FREE_SHIPPING_BEFORE_DISCOUNT`.
- Kolme ajoa versiota kohden on pieni otos, joten oletus pysyy v2:na.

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
- **Jokainen askel tallentuu.** Jokainen agentin klikkaus, kesto ja hinta tallentuu. Ajoa voi seurata livenä, virheen syyn näkee jälkikäteen, ja kaksi ajoa voi verrata rinnakkain.
- **Huijaaminen on estetty.** Agentti näkee kaupan vain selaimen kautta. Bugit päätetään palvelimella, joten niitä ei voi päätellä sivun koodista, ja testi valvoo tätä.
- **Tutkimuskysymys.** Agentit kirjaavat bugit oman MCP-palvelimen kautta, ja sen työkalukuvaukset on versioitu. Näin voi mitata, **miten työkalujen kuvausteksti vaikuttaa agenttien tuloksiin**.

## Tekniikat

TypeScript · Next.js · Model Context Protocol (MCP) · Playwright · Claude API · SQLite + Drizzle · Tailwind CSS + shadcn/ui · Vitest · GitHub Actions
