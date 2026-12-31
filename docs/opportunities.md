# Find opportunities

Other money for what the groups already want. A tile on the Projects page
(`docs/projects.md`), one screen: at most three open calls, who each may suit
and why, what to ask first, a message to copy. The rest is folded.

**The platform proposes, a person decides.** Nothing is sent, no group is
entered for anything, and calls are ordered by closing date, never by "best".

## The steps

| Step | Sees | Gives | Where |
|---|---|---|---|
| themes | what each group told us | themes from a fixed list | `oppThemes` |
| search | those themes, four written angles, the city | addresses | `oppSearch`, the only step on the web |
| open | an address | the page and up to 4 files with its rules, as text | `server/services/funderPages.ts`, no model |
| read | one funder's page and files | the call, each part with its passage | `oppCall` |
| sweep | the same, and every binding sentence nobody used | rules that were missed; what the page does not say is taken away | `oppCall` |
| match | one call, a sheet of facts per group | who it may suit; each rule ok / fails / ask, by the id of a fact | `oppMatch` |
| check | the same | may only take away | `oppMatch` |
| decide | all of it | what is shown | `shared/opportunities.ts`, no model |

`server/services/opportunityFinder.ts` runs them; `shared/opportunities.ts`
decides, and is where the tests are (`e2e/opportunities.spec.ts`).

## What code guarantees, whatever a model says

- **Nothing of a group's reaches the web.** The search is given themes from a
  list in the code and the city. There is no field a name could travel in.
- **We open the page ourselves.** So a quote is in the page's text or it is not
  kept; a date has to be written in its own passage; an e-mail has to be there.
- **A missed rule.** `unusedRules` pulls every binding sentence ("não serão
  aceitas", "deverá", "mínimo") that no condition used and hands it to the
  second reader. Without that second reading the call is not shown at all.
- **An extended deadline.** `laterDeadline` finds a later date beside words
  about the deadline. The page shows both and asks to confirm.
- **An answer needs a fact of that group.** Without one, or with another
  group's, it is a question. So is a rule the model left out.
- **What it costs comes before what it pays.** What a group must raise, put in or
  risk is noted with its passage (`brings`) and opens the card and the message.
  So are when the money arrives, another round, help to apply, and a part of the
  rules the text we got does not have (a table that is a picture).
- **No passage, no claim.** "Open all year" only when the page says it; otherwise
  "the page does not say until when", with the page's date. A call where no rule
  was found is listed as not read, never shown as if it had none.
- **Nobody disappears.** The model may call a link weaker; that is a label. Every
  linked group has its questions and message, unless a rule fails, and then the
  rule is shown. Questions start with the likeliest no for that group.
- **Closed by itself.** `shelfOf` compares with today's date each time the page
  opens. No closing date and no word that it is open all year = not open.
- **What did not open is named**, so nobody thinks it was cleared. So is every
  address above the limit of one look (`MAX_PAGES`).
- **The city answers once.** A rule about the biome or the state gets one answer
  for all groups, from `CITY_FACTS`; asked group by group, it came out both ways.
- **Not everything hangs on the search.** `LISTS` are opened in every look.
- **Addresses are strangers'.** Only http(s), only public addresses, checked when
  connecting and after each redirect; limits on size and time.

## When it runs

- The first time, when somebody asks. After that once a month, when somebody
  opens the screen, and by hand at most once a day. Calls found before are read
  again, so a yearly one that reopens is not lost.
- In the background. Stored in `cohorts.settings.opportunities`; the
  coordination's decisions in `opportunityDecisions`, which a new look keeps.
- Needs the Anthropic key with web search on. `CBO_FAKE_MODEL=1` uses an
  invented funder through the same code.

## What it costs

Measured on 31 Dec 2026 with ten groups, Claude Sonnet 5.6: a look that read 29
pages took 4 minutes and US$3.76, plus up to US$0.50 of search fees. Reading all
the addresses (49 pages, as it does now) added US$1.04. So about **US$5 a look**,
once a month. The limits of time are in `shared/model-pass-budgets.ts`.

## Known limits

- "Worth it" is about the call, not about each group.
- Messages about crowdfunding are long: what a group can lose is never cut.
- A group with no link to a call is not named on it.

- Pages drawn by JavaScript and sites that refuse automatic readers are listed
  as not read.
- A search is not a register: two looks do not find exactly the same calls.
- `CITY_FACTS` is written for Porto Alegre, like the rest of the platform. The
  biome comes from IBGE's list; it keeps the city out of Atlantic Forest calls.
