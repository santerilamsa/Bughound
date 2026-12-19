# BugHound – tekninen kuvaus

Yksityiskohdat osista, jotka [README](../README.md) esittelee lyhyesti.

Selaintestit (`pnpm e2e`) tarvitsevat ensimmäisellä kerralla Chromiumin: `pnpm --filter @bughound/bugikauppa exec playwright install chromium`.

## Istutetut bugit

Bugikauppaan on istutettu kahdeksan bugia, jotka ovat eritasoisia (helppo, keskitaso, vaikea) ja jakautuvat hakuun, tuotesivulle, ostoskoriin, kassalle ja tilaukseen. Jokainen on oman lippunsa takana tiedostossa [`bugs.config.ts`](../apps/bugikauppa/src/bugs.config.ts), ja kaikki ovat oletuksena pois päältä.

```sh
pnpm dev:bugit    # kauppa kaikki bugit päällä: http://localhost:3000
```

Yksittäisen bugin saa päälle tiedostolla `apps/bugikauppa/.env.local` (esim. `NEXT_PUBLIC_BUG_DISCOUNT_STACKS=1`) ja käynnistämällä `pnpm dev` uudelleen.

E2E-testit ajetaan kahta buildia vastaan: puhdas kauppa (kaikki testit menevät läpi) ja kauppa, jossa kaikki bugit ovat päällä (jokainen bugi todistetusti näkyy selaimessa). Evalien vastausavain on tiedostossa `evals/src/bugs.ts`, eikä sitä koskaan anneta agenteille.

**Bugit eivät näy selaimen koodissa.** Agentti ei saa löytää bugia lukemalla sivun JavaScriptiä, koska silloin evalit mittaisivat koodin lukemista eikä testaamista. Next korvaa lippujen arvot buildissa vakioilla, mutta ei poista käyttämätöntä haaraa moduulien välillä: kun asiakaskomponentti luki lipun, selaimelle meni sekä oikea että buginen logiikka (esim. `lippu ? /^\d{4,5}$/ : /^\d{5}$/`) ja lippumoduuli, jonka arvoista näki, mitkä bugit ovat päällä. Siksi lippuja lukee vain palvelinkoodi (`src/lib`: kori, hinnoittelu, kassa, tilaus, haku). Ostoskori on yhä selaimen localStoragessa, mutta jokainen muutos (lisäys, määrän muutos, poisto) tehdään server actionilla, joka palauttaa uuden korin, yläpalkin lukumäärän ja täynnä olevat tuotteet; kassalomakkeen tarkistaa vain palvelin. Kaksi testiä vartioi tätä: `src/client-code.test.ts` (Vitest) seuraa jokaisen `"use client"`-tiedoston importit ja kaatuu, jos `bugs.config.ts` tai lipun nimi on saavutettavissa, ja `e2e/bugit/bundle.spec.ts` lataa kummankin buildin selaimen skriptit ja vaatii ne samoiksi (server actionien build-kohtaiset tunnisteet pois lukien).

## Löydösten MCP-palvelin

`packages/findings-mcp` on agenttien yhteinen muisti: suunnittelija tallentaa testisuunnitelman, testaajat hakevat oman alueensa ja raportoivat bugit.

| Työkalu | Mitä tekee |
| --- | --- |
| `save_test_plan` | Tallentaa ajon testisuunnitelman alueineen |
| `get_test_plan` | Hakee koko suunnitelman tai yhden alueen |
| `save_report` | Vain raportoijalle: ryhmittelee saman bugin löydökset raportiksi |
| `create_finding` | Tallentaa bugin: vakavuus, osoite, toistovaiheet, odotettu ja todellinen tulos |
| `list_findings` | Listaa ajon löydökset, jotta samaa bugia ei raportoida kahdesti |

Orkestroija käynnistää jokaiselle agentille oman palvelinprosessin (stdio) ja antaa ajon ja agentin tunnisteen ympäristömuuttujina, joten agentti ei voi kirjoittaa toisen ajon tietoihin. Prosessit jakavat saman SQLite-tiedoston. Työkalukuvaukset ovat yhdessä tiedostossa (`src/descriptions.ts`) ja versioitu: jokainen löydös tallentaa, millä kuvausversiolla se tehtiin, jotta evaleissa voi verrata versioita.

## Agentit

`packages/agents` sisältää agenttisilmukan: malli pyytää työkaluja, silmukka ajaa ne MCP:n kautta ja palauttaa tulokset, kunnes agentti on valmis. Jokainen agentti saa oman selaimen (Playwright MCP, eristetty profiili) ja oman findings-palvelimensa.

* **Suunnittelija** käy jokaisen käyttäjäpolun loppuun asti ja tallentaa testisuunnitelman, jossa on 3–6 aluetta. Jokainen sivu, lomake ja syötekenttä kuuluu johonkin alueeseen.
* **Testaajat** tutkivat kukin omaa aluettaan rinnakkain: kentät kelvollisilla ja kelvottomilla arvoilla, polut loppuun asti. Lopuksi ne kertovat, mitä jäi testaamatta, ja raportoivat bugit.
* **Raportoija** yhdistää lopuksi samaa bugia koskevat löydökset. Alkuperäiset löydökset säilyvät, ja työkalu hylkää raportin, joka hukkaa tai keksii löydöksen.

Kierrosraja (`--max-turns`, oletus 80) pysäyttää eksyneen agentin. Promptit ovat versioituja (`src/prompts.ts`), ja jokainen eval-ajo tallentaa version.

Silmukka on kirjoitettu itse (ei SDK:n tool runneria), jotta jokaisesta työkalukutsusta syntyy tapahtuma hallintapaneelin aikajanalle. Kustannus lasketaan joka kierrokselta, ja keskustelu välimuistitetaan (prompt caching), joten pitkässä ajossa maksetaan täysi hinta vain uusista tokeneista.

## Orkestroija

`packages/orchestrator` pilkkoo ajon töiksi: ensin suunnittelija, sitten yksi testaajatyö jokaista testisuunnitelman aluetta kohden. Työt kulkevat tehtäväjonon kautta:

* **Workerit:** `--testers` kertoo, montako testaajaa ajetaan yhtä aikaa. Kaikki alueet testataan, ja loput odottavat jonossa vuoroaan.
* **Uudelleenyritykset:** kaatunut agentti (esim. selain tai MCP-palvelin kaatui) yritetään uudelleen kasvavalla viiveellä (1 s, 2 s, 4 s …), enintään `--attempts` kertaa.
* **Dead letter queue:** jos testaaja kaatuu joka yrityksellä, se kirjataan epäonnistuneeksi ja muut jatkavat. Jos suunnittelija ei saa tallennettua testisuunnitelmaa, koko ajo epäonnistuu, koska testattavaa ei ole.

Ajon hintaan lasketaan jokainen yritys, myös kaatuneet: kaatuessaankin agentti kertoo, mitä sen jo tehdyt kierrokset maksoivat. Loppuyhteenveto näyttää erikseen, paljonko kaatuneet yritykset maksoivat.

Jono on toistaiseksi muistissa, koska yksi ajo elää yhdessä prosessissa. Jokaisesta jonon vaiheesta syntyy tapahtuma, jonka hallintapaneeli voi myöhemmin näyttää.

Kokeile (maksaa API-kutsuja):

```sh
ant auth login        # tai ANTHROPIC_API_KEY tiedostoon .env
pnpm dev:bugit        # kauppa bugit päällä portissa 3000
pnpm agents --url http://localhost:3000 --testers 2 --model claude-haiku-5-5 --budget 0.20
```

`--budget` (oletus 0,50 $) on koko ajon yhteinen kattohinta: jokainen agentti tarkistaa sen ennen jokaista kierrosta, ja jonossa odottavat testaajat jäävät käynnistämättä, kun budjetti on käytetty. Ajo voi ylittää katon enintään yhden kierroksen verran jokaista samaan aikaan käynnissä olevaa agenttia kohden. Halvin malli on Claude Haiku 5.5 (0,10 $ / 0,50 $ miljoonalta tokenilta, yli 100 000 tokenin prompteissa viisinkertainen).

## Ajon jälki

Jokainen ajo kirjoittaa tiedoston `trace.jsonl`: `pnpm agents` kansioon `data/<ajo>/`, eval-ajo kansioon `evals/results/<ajo>/`. Tallennin (`packages/orchestrator/src/trace.ts`) kuuntelee agenttien ja jonon tapahtumia ja kirjoittaa jokaisesta yhden JSON-rivin heti, joten kaatuneestakin ajosta jää jälki.

* **Otsikkorivi** (ensimmäinen rivi): `traceVersion`, `runId`, `startedAt`, `runner` (`api` tai `claude-code`), malli, effort, osoite, `promptsVersion`, `descriptionsVersion` ja eval-ajoissa päällä olleet bugit.
* **Tapahtumarivit:** `{ seq, at, source, event }`. `at` on millisekunteja ajon alusta, `source` on `agent` tai `queue`, ja `event` on agentin tai jonon oma tapahtuma: `thinking`, `text`, `tool_call`, `tool_result`, `usage` (kierroksen ja kertynyt hinta), `done` sekä jonon `job_*`. Sama muoto on hallintapaneelin `RunEvent`, joten tallennettu ja live-ajo luetaan samalla koodilla.
* **Työkalutulokset** saavat keston (`durationMs`, kutsusta tulokseen). Yli 20 000 merkin teksti (esim. saavutettavuuspuu) lyhennetään, ja alkuperäinen pituus jää kenttään `textLength`. Kuvat tallennetaan tiedostoiksi `screenshots/<seq>.png`, ja rivi viittaa niihin kentässä `screenshots`.
* **Versiointi:** `TRACE_VERSION` kasvaa, kun muoto muuttuu. `readTrace` kieltäytyy lukemasta uudempaa versiota kuin tuntee.

**Ajattelu.** Nykymallit (Haiku 5.5, Opus 5.5) ajattelevat aina, mutta palauttavat oletuksena ajattelulohkon tyhjänä (`display: "omitted"`). Jälkeen tallentuu silloin vain se, että malli ajatteli ja missä kohtaa. Claude Code -ajossa lohko on samoin tyhjä, mutta Claude Code kertoo ajattelutokenien arvion, joka tallentuu kenttään `tokens`. API-ajossa `--thinking-summaries` pyytää luettavan tiivistelmän (`display: "summarized"`): se muuttaa vain näkyvyyttä, ei mallin toimintaa eikä hintaa, ja asetus tallentuu otsikkoon ja `run.json`-tiedostoon.

**Katselin.** Hallintapaneelin sivu `/ajot` listaa ajot, joilla on jälki (`evals/results/`, `data/` ja keksitty esimerkkiajo `apps/dashboard/src/trace/fixtures/`), ja `/ajot/<ajo>` näyttää yhden ajon. Palvelin lukee jäljen levyltä (`@bughound/orchestrator/trace-file`, joka ei tarvitse ajonaikana muuta kuin `node:fs`:n) ja rakentaa siitä saman näkymätilan kuin Live-ajo (`src/live/state.ts`). Askeleeseen liitetään agentin edeltävä teksti ja ajattelun määrä, ja kierroksen hinta jaetaan tasan kierroksen kutsuille. Löydökset (`run.json`) yhdistetään `create_finding`-kutsuun palvelimen palauttaman id:n tai agentin ja otsikon perusteella, ja tuomiot (`judgments.json`) merkitään samassa järjestyksessä kuin eval laskee duplikaatit. `?askel=<seq>` avaa askeleen suoraan. Claude Code -ajossa kierroksen hinta on arvio (viestin ensimmäisen rivin käyttö); agentin kokonaishinta tulee `done`-tapahtumasta.

**Vertailu.** `/vertaa?a=<ajo>&b=<ajo>` asettaa kaksi ajoa rinnakkain; A on lähtötaso ja B muutos. Ajot valitaan `/ajot`-listan valintaruuduilla (tavallinen GET-lomake, `?ajo=…&ajo=…`, jolloin vanhempi ajo on A) tai ajon sivun linkistä "Vertaa toiseen ajoon". Sivu näyttää:

* **asetukset** jäljen otsakkeesta ja `run.json`:sta (kierrosraja ja testaajien määrä puuttuvat otsakkeesta): eroavat rivit korostetaan, koska ne ovat kokeen muuttuja, esimerkiksi työkalukuvaukset v1 → v2
* **mittarit** ja muutos B − A: recall ja precision tulevat `score.json`:sta tai sen puuttuessa tuomioista, muut luvut (hinta, kesto, kierrokset, kutsut, virheet) jäljestä; vihreä tarkoittaa parempaa, punainen huonompaa
* **istutetut bugit**: löysikö kumpikin ajo bugin, ja linkki askeleeseen, jolla agentti tallensi löydöksen; "Ei päällä", jos bugi ei ollut ajossa päällä, ja "Ei arvioitu", jos ajolla ei ole tuomioita
* **käyttäytyminen**: agenttien kierrokset, kutsut ja hinta (agentti, joka puuttuu toisesta ajosta, näkyy viivana), työkalujen käyttömäärät ja kaksi aikajanaa samalla aika-asteikolla, jolloin tahdin ero näkyy suoraan

Vertailulogiikka on puhtaina funktioina tiedostossa `apps/dashboard/src/trace/compare.ts`, ja sitä testataan kahdella keksityllä esimerkkiajolla (`esimerkkiajo` v1 ja `esimerkkiajo-v2` v2, jossa on eri agenttijoukko). Selaimelle lähetetään aikajanoja varten kevennetty näkymä ilman työkalujen vastaustekstejä.

## Evalit

`evals/` mittaa, kuinka hyvin ajo onnistui, vertaamalla löydöksiä istutettuihin bugeihin.

```sh
pnpm eval run --budget 0.50   # rakentaa kaupan bugit päällä, ajaa agentit ja pisteyttää (maksaa API-kutsuja)
pnpm eval score               # pisteyttää viimeisimmän tallennetun ajon ilman API-kutsuja
```

`--bugs all|none|BUG_A,BUG_B` valitsee päällä olevat bugit. Ajo, jossa bugeja ei ole (`none`), mittaa väärät hälytykset. `--descriptions v1|v2|v3` valitsee työkalukuvausten version (katso alla). Eval-kauppa käynnistyy omaan porttiinsa (4200), ja jokainen lippu asetetaan erikseen, joten `.env.local` ei voi muuttaa tulosta.

**Työkalukuvausten versiot.** `--descriptions` valitsee, minkä version findings-työkalujen kuvauksista agentit näkevät; sama valinta on myös komennolla `pnpm agents`. Versio tallentuu ajon jälkeen, `run.json`- ja `score.json`-asetuksiin sekä jokaiseen löydökseen ja raporttiin.

| Versio | Mitä agentit näkevät |
| --- | --- |
| v1 | ensimmäiset kuvaukset |
| v2 (oletus) | v1 + raportoijan `save_report`; testaajille sanasta sanaan sama kuin v1 |
| v3 | löydös vaatii näyttöä: bugi toistettu kahdesti, odotus perustuu siihen, mitä sovellus näyttää tai mihin tavallinen käyttäjä luottaa, ja päällekkäisyys arvioidaan syyn eikä sanamuodon mukaan |

Oletus pysyy v2:na, kunnes v3 on mitattu sitä vastaan.

**Koe: v2 vs v3 (19.12.2026).** Kolme ajoa kummallakin versiolla vuorotellen (v2, v3, v2, …), muuten samat asetukset: `--runner claude-code --budget 2`, Claude Haiku 5.5, kaikki kahdeksan bugia päällä. Luvut ovat raportoijan raportista; ajot ovat kansioissa `evals/results/eval-2026-12-19T*`.

| Ajo | Versio | Löydetyt bugit | Oikeita raportteja | Väärät hälytykset | Hinta | Kesto |
| --- | --- | --- | --- | --- | --- | --- |
| 10-10 | v2 | 8 / 8 | 9 / 12 (75 %) | 2 | 0,43 $ | 11 min |
| 10-22 | v3 | 7 / 8 | 8 / 12 (67 %) | 3 | 0,25 $ | 9 min |
| 10-32 | v2 | 8 / 8 | 9 / 16 (56 %) | 6 | 0,22 $ | 8 min |
| 10-41 | v3 | 8 / 8 | 9 / 12 (75 %) | 2 | 0,21 $ | 8 min |
| 10-49 | v2 | 8 / 8 | 9 / 15 (60 %) | 5 | 0,39 $ | 9 min |
| 10-59 | v3 | 7 / 8 | 8 / 10 (80 %) | 1 | 0,32 $ | 9 min |
| **v2 yhteensä** | | **100 %** | **63 %** (27 / 43) | **4,3 / ajo** | 0,35 $ | 10 min |
| **v3 yhteensä** | | **92 %** | **74 %** (25 / 34) | **2,0 / ajo** | 0,26 $ | 9 min |

Kussakin ajossa yksi raportti oli päällekkäinen; se lasketaan raportteihin mutta ei vääriin hälytyksiin.

* v3 vähensi vääriä hälytyksiä noin puoleen ja nosti precisionia noin 11 prosenttiyksikköä, koska testaajat kirjasivat vähemmän löydöksiä (keskimäärin 11 vs 16).
* Hinta: v3 jätti kahdessa ajossa kolmesta löytämättä vaikean bugin `BUG_FREE_SHIPPING_BEFORE_DISCOUNT`. Näyttövaatimus (toista kahdesti, odotus sovelluksesta) näyttää karsivan myös oikeita mutta vaikeasti todistettavia löydöksiä.
* Ajojen hajonta on suuri (v2:n precision 56–75 %, v3:n 67–80 %, alueet menevät päällekkäin), joten kolme ajoa versiota kohden antaa suunnan mutta ei tilastollista varmuutta. Oletus pysyy toistaiseksi v2:na.

| Mittari | Mitä tarkoittaa |
| --- | --- |
| recall | kuinka monta päällä olevista bugeista löytyi (myös vaikeustasoittain) |
| precision | kuinka moni löydös kuvaa oikeaa istutettua bugia |
| päällekkäisiä | löydökset bugista, joka oli jo raportoitu |
| hinta | agenttien API-kustannus; tuomarin hinta erikseen |

Luvut lasketaan sekä testaajien löydöksistä että raportoijan ryhmistä, joten nähdään, parantaako vai huonontaako raportoija tulosta: kahden eri bugin yhdistäminen laskee raportin recallia.

**Tuomari** päättää, mitä bugia kukin löydös kuvaa. `run` käyttää oletuksena mallia (`--judge-model`, oletus Claude Haiku 5.5), `score` ihmistä: se kirjoittaa tiedoston `judgments.json`, johon tuomiot täytetään käsin. Mallin tuomiot menevät samaan tiedostoon, joten ne voi tarkistaa, korjata ja pisteyttää uudelleen.

Jokaisesta ajosta tallentuu kansioon `evals/results/<ajo>/` asetukset ja löydökset (`run.json`), tuomiot (`judgments.json`), tulos (`score.json`) ja ajon jälki (`trace.jsonl`, katso [Ajon jälki](#ajon-jälki)).

### Evalit Claude-tilauksella

`--runner claude-code` ajaa samat agentit Claude Coden headless-tilassa (`claude -p`), joten erillistä API-laskua ei synny. Ajo kuluttaa tilauksen käyttörajaa.

```sh
claude auth login                                  # kerran, vaatii Claude Coden komentoriviversion
pnpm eval run --runner claude-code --budget 2.00
```

Promptit, tehtävät ja MCP-palvelimet ovat samat kuin API-ajossa. Agentilta on kytketty pois tiedostot, komentorivi, verkko ja käyttäjän omat asetukset, se käynnistetään tyhjässä kansiossa repon ulkopuolella, eikä API-avainta anneta sille. Myös tuomari ajetaan tilauksella. Claude Coden oma runko mallin ympärillä on erilainen kuin BugHoundin silmukka, joten tuloksia ei saa verrata API-ajoihin; `run.json` kertoo, kumpi ajo oli. Hinnat ovat tilauksella laskennallisia. Jos `claude` ei ole polulla, anna sen sijainti muuttujassa `CLAUDE_BIN`.

## Ilmainen demo Claude Codella

Ilman API-maksuja agenttina voi käyttää Claude Codea omalla Claude-tilauksella. Se saa samat työkalut kuin BugHoundin testaajat: oman findings-palvelimen ja Playwright MCP:n selaimen.

```sh
pnpm dev:bugit    # kauppa bugit päällä
pnpm demo         # luo kansion ../bughound-demo ja uuden ajon
```

Avaa kansio `../bughound-demo` Claude Codessa (työpöytäsovellus tai `claude` terminaalissa), hyväksy MCP-palvelimet ja kirjoita "Aloita testaus". Selainikkunasta näkee, mitä testaaja tekee. Löydökset näkee komennolla `pnpm findings`.

Demokansio on tarkoituksella repon ulkopuolella: Claude Code lukee kaikki yläkansioiden CLAUDE.md-tiedostot, ja repon dokumentaatio kertoo bugeista. Kansion asetukset estävät myös tiedostojen lukemisen ja komentorivin, joten testaaja näkee kaupan vain selaimen kautta. Tämä on demo, ei eval: oikeat mittaukset tehdään `pnpm agents`-ajoilla, joissa malli, prompti ja kustannus ovat hallinnassa.

## Hallintapaneeli

`apps/dashboard` näyttää ajon, kun se etenee. **Live-ajo** (`/`) näyttää käynnissä olevan ajon reaaliajassa:

* jokaisella agentilla on oma kaistansa yhteisellä aikajanalla, jossa näkyvät työkalukutsut, virheet ja löydökset
* tapahtumaloki kertoo, mitä kukin agentti teki; kaistaa klikkaamalla näkee vain yhden agentin
* löydös ilmestyy korttina, kun findings-palvelin on hyväksynyt sen
* kun ajo on valmis, sivu kertoo sen ja linkittää ajon katselimeen (`/ajot/<ajo>`)

Etusivu ohjaa uusimpaan käynnissä olevaan ajoon (`/live/<ajo>`): sen jälkeä on muutettu kahden minuutin sisällä, eikä ajo ole vielä valmis. Jos ajoa ei ole käynnissä, sivu toistaa keksittyä esimerkkiajoa (`src/live/mock-run.ts`) ja kertoo sen.

**Live-päivitys (SSE).** Selain kuuntelee osoitetta `/live/<ajo>/tapahtumat` `EventSource`lla. Reitti seuraa ajon `trace.jsonl`-tiedostoa (`src/live/stream.ts`): se lukee tiedostoa 0,3 sekunnin välein siitä kohdasta, johon edellinen luku jäi, ja lähettää vain kokonaiset rivit. Tiedoston kasvun seuraaminen on yksinkertaisempi kuin orkestroijan oma lähetys, koska ajo (`pnpm agents` tai eval) on eri prosessi kuin Next.js, eikä sitä tarvitse muuttaa. Sama tiedosto on myös ajon pysyvä loki, joten uudelleenyhdistäminen on helppoa: jokaisen viestin id on rivin `seq`, ja kun yhteys katkeaa, selain lähettää viimeisen id:n otsakkeessa `Last-Event-ID`, jolloin palvelin jatkaa sen jälkeisestä rivistä. Asiakas hylkää lisäksi rivit, joiden `seq` on jo nähty, joten mikään tapahtuma ei näy kahdesti.

Virta alkaa `header`-tapahtumalla (malli, osoite), ja sen jälkeen jokainen rivi on oma viestinsä. Työkalujen pitkät vastaukset, kuten saavutettavuuspuu, lyhennetään 600 merkkiin (koko teksti on katselimessa). Kuvia ei lähetetä virrassa, vaan rivi kertoo kuvan polun (`screenshots/<seq>.png`), ja selain hakee kuvan katselimen kuvareitiltä. Ajo on valmis, kun raportoija on lopettanut, suunnittelija on luovuttanut, eval on kirjoittanut `run.json`-tiedoston tai kaikki työt ovat päättyneet eikä uusia rivejä ole tullut 15 sekuntiin (ajo, jossa ei ole löydöksiä, ei käynnistä raportoijaa). Silloin palvelin lähettää `end`-tapahtuman ja sulkee virran, ja selain sulkee `EventSource`n, jottei se yhdistä uudelleen. Tila rakennetaan samalla funktiolla kuin katselimessa (`buildRunView`).

Live-näkymää voi kokeilla ilman API-kutsuja toistamalla tallennetun ajon: skripti kirjoittaa sen rivit uuteen kansioon `data/replay-<aika>/` alkuperäisessä tahdissa tai nopeutettuna. Etusivu ohjaa toistoon automaattisesti.

```sh
pnpm --filter @bughound/dashboard replay evals/results/<ajo> --speed 10
```

```sh
pnpm dev    # hallintapaneeli: http://localhost:3001
```

