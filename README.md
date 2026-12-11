# TrialScout — an open agentic website for blood cancer clinical trials

TrialScout helps patients, families and doctors find clinical trials for blood cancers and
blood disorders (leukemias, lymphomas, myeloma, MDS, myeloproliferative neoplasms, aplastic
anemia, transplant and GVHD) in **live ClinicalTrials.gov records**, and ask about them in
**any language**. It explains who can join in plain words, keeps a shortlist in the
browser and prepares a printable sheet to discuss with the treating hematologist.

It is an **open agentic website** built to the
[Worldwide Agentic Web MVP spec](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
for the Open Agentic Web Challenge.

## Why

Trials are often the best option for patients with relapsed or high-risk blood cancers, yet
many patients — especially outside major academic centers, and in countries like Ukraine —
never hear about one. Trial records are in English and written for investigators. TrialScout
lets anyone ask in their own language, and lets any clinic or patient-group website call the
same agent for its own visitors.

## What makes it an open agentic website

| Spec element | Where |
| --- | --- |
| Public JSON describing the agent network | [`trial_scout.network.json`](trial_scout.network.json), listed in [`agent-manifest.json`](agent-manifest.json) |
| Runtime that runs the network in the browser | [`runtime/`](runtime/) (agentify-website runtime, unchanged) |
| Interface for users | The chat in the **Ask TrialScout** section of [`index.html`](index.html) |
| Visitor-chosen LLM and key | **⚙ AI model settings** under the chat (BYOK; hosted Otari by default) |
| Interacts with the website | Six `website_*` actions in [`site-actions.js`](site-actions.js) that call the page's own functions |
| Can be called by other agentic websites | [`bridge/`](bridge/) shares three public reads with every site: `get_page_state`, `search_trials`, `get_trial_details` |
| Discovery | [`.well-known/nsdeploy.json`](.well-known/nsdeploy.json), [`agent-mcp.json`](agent-mcp.json) |

**Network URL** (for other agent sites): `<site URL>/trial_scout`

### Actions

| Action | Effect | What it does |
| --- | --- | --- |
| `get_page_state` | read | Site facts, privacy, limits, the latest search, the shortlist |
| `search_trials` | read | Live search by condition, keyword, country, phase and status |
| `get_trial_details` | read | Summary, full eligibility criteria as written, sites |
| `add_to_shortlist` | write | Saves a trial in this browser (reversible) |
| `remove_from_shortlist` | write | Removes it |
| `open_discussion_sheet` | write | Shows a printable sheet with questions for the doctor |

There are no irreversible actions. Data is read straight from the public
ClinicalTrials.gov API v2, which allows browser calls (CORS). There is no server.

## Safety rules

The assistant gives information, not medical advice. It never says a person is or is not
eligible — it shows which written criteria fit or may not fit, and says only the trial team
decides after screening. It never recommends treatment, interprets results or discusses
prognosis, and sends anyone describing an emergency to their doctor or emergency services
first. It never asks for names, birth dates or record numbers.

## Run it locally

```shell
node <agentic-web>/skills/agentify-website/scripts/serve_site.mjs . --port 8080
```

Then open http://localhost:8080 and add your own key in **⚙ AI model settings**.

## Limits

- Static hosting; GitHub Pages cannot set the Content-Security-Policy header the skill
  recommends for `runtime/sandbox-worker.js`.
- The LLM provider must allow browser calls (CORS).
- Search quality depends on ClinicalTrials.gov's own search.
- The network file, including instructions, is public.

## Credits

Built by Serhii Horbachov, MD, a hematologist and bone marrow transplant physician from
Ukraine, with AI assistance (Claude). Trial data: ClinicalTrials.gov, U.S. National Library
of Medicine. TrialScout is not affiliated with ClinicalTrials.gov, NLM or any trial sponsor.
The browser runtime in `runtime/` comes from the agentic-web repository and keeps its own
license (`runtime/LICENSE.txt`).
