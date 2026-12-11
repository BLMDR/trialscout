// TrialScout page script. It exports App.page, the one object the page's own buttons and
// the assistant's site actions (site-actions.js) both use, so they share the same rules.
import { TrialsApi } from "./trials-api.js";
import { SiteFacts } from "./site-facts.js";

/**
 * Small helpers for building DOM nodes without HTML strings.
 */
class Dom {
  /**
   * Create an element.
   *
   * :param tag: The tag name.
   * :param props: Properties to set, such as className or textContent.
   * :param children: Child nodes or strings.
   * :return: The element.
   */
  static el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === "dataset") {
        Object.assign(node.dataset, value);
      } else if (key in node) {
        node[key] = value;
      } else {
        node.setAttribute(key, value);
      }
    }
    for (const child of [].concat(children)) {
      if (child === null || child === undefined || child === false) continue;
      node.append(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  /**
   * Remove every child of a node.
   *
   * :param node: The node.
   */
  static clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }
}

/**
 * The page: search, details, shortlist and a discussion sheet, kept in one state object.
 */
class TrialScoutPage {
  static STORAGE_KEY = "trialscout.shortlist.v1";
  static MAX_SHORTLIST = 12;
  static PHASE_LABELS = {
    EARLY_PHASE1: "Early phase 1", PHASE1: "Phase 1", PHASE2: "Phase 2",
    PHASE3: "Phase 3", PHASE4: "Phase 4", NA: "Not applicable",
  };
  static STATUS_LABELS = {
    RECRUITING: "Recruiting", NOT_YET_RECRUITING: "Not yet recruiting",
    ACTIVE_NOT_RECRUITING: "Active, not recruiting", COMPLETED: "Completed",
  };
  static QUESTIONS = [
    "Could I be eligible for this trial, given my diagnosis, earlier treatment and test results?",
    "What would joining change compared with my current treatment plan?",
    "How often would I need to travel to the trial site, and who covers travel costs?",
    "What happens if the treatment does not work for me, or if I want to leave the trial?",
    "Can you contact the trial team, or should I contact them myself?",
  ];

  /**
   * Find an element by id, or null when there is no page (as in Node tests).
   *
   * :param id: The element id.
   * :return: The element or null.
   */
  static byId(id) {
    return typeof document === "undefined" ? null : document.getElementById(id);
  }

  constructor() {
    this.lastSearch = null;
    this.details = null;
    this.shortlist = this.loadShortlist();
    this.sheetOpen = false;
  }

  // ---------- state ----------

  /**
   * Return a plain copy of what the page knows and shows.
   *
   * :return: The page facts, the latest search and the shortlist.
   */
  getState() {
    return {
      today: new Date().toISOString().slice(0, 10),
      facts: SiteFacts.facts(),
      conditionShortcuts: TrialsApi.CONDITIONS,
      lastSearch: this.lastSearch ? {
        query: this.lastSearch.query,
        totalCount: this.lastSearch.totalCount,
        shown: this.lastSearch.trials.map((t) => ({ nctId: t.nctId, title: t.title })),
        hasMore: Boolean(this.lastSearch.nextPageToken),
      } : null,
      openDetails: this.details ? { nctId: this.details.nctId, title: this.details.title } : null,
      shortlist: this.shortlist.map((item) => ({ ...item })),
      discussionSheetOpen: this.sheetOpen,
    };
  }

  // ---------- operations ----------

  /**
   * Run a search and show the results.
   *
   * :param params: {condition, keyword, country, phase, status, pageSize}.
   * :return: A promise of the search result or {ok: false, reason}.
   */
  async search(params) {
    const result = await TrialsApi.search(params);
    if (!result.ok) {
      this.renderMessage(result.reason);
      return result;
    }
    this.lastSearch = result;
    this.syncForm(result.query);
    this.renderResults();
    return result;
  }

  /**
   * Load the next page of the latest search and append it.
   *
   * :return: A promise of the next page, or {ok: false, reason}.
   */
  async searchMore() {
    if (!this.lastSearch || !this.lastSearch.nextPageToken) {
      return { ok: false, reason: "There are no more results for the latest search." };
    }
    const q = this.lastSearch.query;
    const result = await TrialsApi.search({ ...q, pageToken: this.lastSearch.nextPageToken });
    if (!result.ok) return result;
    this.lastSearch = { ...result, trials: [...this.lastSearch.trials, ...result.trials] };
    this.renderResults();
    return result;
  }

  /**
   * Open one study's details on the page.
   *
   * :param nctId: The NCT number.
   * :param country: Optional country whose sites to list first.
   * :return: A promise of {ok, trial} or {ok: false, reason}.
   */
  async openDetails(nctId, country = "") {
    const wanted = country || this.lastSearch?.query?.country || "";
    const result = await TrialsApi.details(nctId, wanted);
    if (!result.ok) {
      this.renderMessage(result.reason);
      return result;
    }
    this.details = result.trial;
    this.renderDetails();
    return result;
  }

  /**
   * Add a study to the shortlist kept in this browser.
   *
   * :param nctId: The NCT number.
   * :return: A promise of {ok, shortlist} or {ok: false, reason}.
   */
  async addToShortlist(nctId) {
    const id = String(nctId || "").trim().toUpperCase();
    if (!TrialsApi.NCT_PATTERN.test(id)) {
      return { ok: false, reason: "An NCT number has NCT and 8 digits, such as NCT05645107." };
    }
    if (this.shortlist.some((item) => item.nctId === id)) {
      return { ok: true, alreadyThere: true, shortlist: this.shortlist.map((i) => ({ ...i })) };
    }
    if (this.shortlist.length >= TrialScoutPage.MAX_SHORTLIST) {
      return { ok: false, reason: `The shortlist holds at most ${TrialScoutPage.MAX_SHORTLIST} trials. Remove one first.` };
    }
    let known = this.lastSearch?.trials.find((t) => t.nctId === id)
      || (this.details && this.details.nctId === id ? this.details : null);
    if (!known) {
      const read = await TrialsApi.details(id);
      if (!read.ok) return read;
      known = read.trial;
    }
    this.shortlist.push({
      nctId: id, title: known.title, status: known.status, phases: known.phases,
      link: known.link, addedOn: new Date().toISOString().slice(0, 10),
    });
    this.saveShortlist();
    this.renderShortlist();
    return { ok: true, shortlist: this.shortlist.map((i) => ({ ...i })) };
  }

  /**
   * Remove a study from the shortlist.
   *
   * :param nctId: The NCT number.
   * :return: {ok, shortlist} or {ok: false, reason}.
   */
  removeFromShortlist(nctId) {
    const id = String(nctId || "").trim().toUpperCase();
    const before = this.shortlist.length;
    this.shortlist = this.shortlist.filter((item) => item.nctId !== id);
    if (this.shortlist.length === before) {
      return { ok: false, reason: `${id} is not on the shortlist.` };
    }
    this.saveShortlist();
    this.renderShortlist();
    if (this.sheetOpen) this.renderSheet();
    return { ok: true, shortlist: this.shortlist.map((i) => ({ ...i })) };
  }

  /**
   * Show the printable discussion sheet for the shortlisted trials.
   *
   * :return: {ok, trials, questions} or {ok: false, reason}.
   */
  openDiscussionSheet() {
    if (this.shortlist.length === 0) {
      return { ok: false, reason: "The shortlist is empty. Add at least one trial first." };
    }
    this.sheetOpen = true;
    this.renderSheet();
    return { ok: true, trials: this.shortlist.map((i) => ({ ...i })), questions: [...TrialScoutPage.QUESTIONS] };
  }

  // ---------- storage ----------

  loadShortlist() {
    try {
      const raw = globalThis.localStorage?.getItem(TrialScoutPage.STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((i) => TrialsApi.NCT_PATTERN.test(i.nctId)).slice(0, TrialScoutPage.MAX_SHORTLIST) : [];
    } catch {
      return [];
    }
  }

  saveShortlist() {
    try {
      globalThis.localStorage?.setItem(TrialScoutPage.STORAGE_KEY, JSON.stringify(this.shortlist));
    } catch {
      // Storage may be off; the shortlist still works for this visit.
    }
  }

  // ---------- rendering ----------

  static label(map, value) {
    return map[value] || value || "Unknown";
  }

  syncForm(query) {
    const form = TrialScoutPage.byId("search-form");
    if (!form) return;
    const shortcut = Object.entries(TrialsApi.CONDITIONS).find(([, name]) => name === query.condition);
    form.condition.value = shortcut ? shortcut[0] : "other";
    form.conditionText.value = shortcut ? "" : query.condition;
    form.keyword.value = query.keyword || "";
    form.country.value = query.country || "";
    form.phase.value = query.phase || "";
    form.status.value = query.status || "OPEN";
  }

  renderMessage(text) {
    const box = TrialScoutPage.byId("results");
    if (!box) return;
    Dom.clear(box);
    box.append(Dom.el("p", { className: "notice", textContent: text }));
  }

  renderResults() {
    const box = TrialScoutPage.byId("results");
    if (!box || !this.lastSearch) return;
    Dom.clear(box);
    const s = this.lastSearch;
    const where = s.query.country ? ` in ${s.query.country}` : "";
    box.append(Dom.el("p", { className: "result-count" },
      `${s.totalCount} ${s.totalCount === 1 ? "study" : "studies"} for “${s.query.condition}”${where}. Showing ${s.trials.length}.`));
    if (s.trials.length === 0) {
      box.append(Dom.el("p", { className: "notice", textContent: "No matching studies. Try another country, no phase filter, or a broader condition name." }));
      return;
    }
    const list = Dom.el("ol", { className: "trial-list" });
    for (const t of s.trials) {
      const inList = this.shortlist.some((i) => i.nctId === t.nctId);
      const meta = [
        TrialScoutPage.label(TrialScoutPage.STATUS_LABELS, t.status),
        t.phases.map((p) => TrialScoutPage.label(TrialScoutPage.PHASE_LABELS, p)).join(" / ") || "Phase not given",
        t.minimumAge ? `Age ${t.minimumAge}${t.maximumAge ? `–${t.maximumAge}` : "+"}` : null,
      ].filter(Boolean).join(" · ");
      const places = s.query.country && t.sitesInCountry
        ? `${t.sitesInCountry} site${t.sitesInCountry === 1 ? "" : "s"} in ${s.query.country}: ${t.citiesInCountry.join(", ")}`
        : `${t.countryCount} countr${t.countryCount === 1 ? "y" : "ies"}${t.countries.length ? `: ${t.countries.slice(0, 5).join(", ")}${t.countryCount > 5 ? "…" : ""}` : ""}`;
      const item = Dom.el("li", { className: "trial-card" }, [
        Dom.el("p", { className: "trial-id" }, [Dom.el("a", { href: t.link, target: "_blank", rel: "noopener", textContent: t.nctId })]),
        Dom.el("h3", { textContent: t.title }),
        Dom.el("p", { className: "trial-meta", textContent: meta }),
        Dom.el("p", { className: "trial-places", textContent: places }),
        t.interventions.length ? Dom.el("p", { className: "trial-tx", textContent: `Tests: ${t.interventions.join(", ")}` }) : null,
        Dom.el("div", { className: "card-actions" }, [
          Dom.el("button", { type: "button", className: "btn ghost", textContent: "Details", dataset: { action: "details", id: t.nctId } }),
          Dom.el("button", { type: "button", className: "btn", textContent: inList ? "On shortlist ✓" : "Add to shortlist", disabled: inList, dataset: { action: "add", id: t.nctId } }),
        ]),
      ]);
      list.append(item);
    }
    box.append(list);
    if (s.nextPageToken) {
      box.append(Dom.el("button", { type: "button", className: "btn ghost more", textContent: "Show more", dataset: { action: "more" } }));
    }
  }

  renderDetails() {
    const box = TrialScoutPage.byId("details");
    if (!box || !this.details) return;
    const t = this.details;
    Dom.clear(box);
    box.hidden = false;
    const sites = Dom.el("ul", { className: "sites" }, t.sites.map((s) =>
      Dom.el("li", { textContent: [s.facility, s.city, s.country, s.status ? `(${TrialScoutPage.label(TrialScoutPage.STATUS_LABELS, s.status).toLowerCase()})` : ""].filter(Boolean).join(", ") })));
    box.append(
      Dom.el("div", { className: "details-head" }, [
        Dom.el("h2", { id: "details-heading", textContent: t.title }),
        Dom.el("button", { type: "button", className: "btn ghost", textContent: "Close", dataset: { action: "close-details" } }),
      ]),
      Dom.el("p", { className: "trial-meta" }, [
        Dom.el("a", { href: t.link, target: "_blank", rel: "noopener", textContent: `${t.nctId} on ClinicalTrials.gov` }),
        ` · ${TrialScoutPage.label(TrialScoutPage.STATUS_LABELS, t.status)} · ${t.phases.map((p) => TrialScoutPage.label(TrialScoutPage.PHASE_LABELS, p)).join(" / ") || "Phase not given"} · Sponsor: ${t.sponsor || "not given"}`,
      ]),
      t.summary ? Dom.el("p", { textContent: t.summary }) : null,
      Dom.el("h3", { textContent: "Who can join (as written by the trial team)" }),
      Dom.el("p", { className: "trial-meta", textContent: `Age: ${t.minimumAge || "not given"}${t.maximumAge ? ` to ${t.maximumAge}` : " and older"} · Sex: ${t.sex || "not given"}` }),
      Dom.el("pre", { className: "criteria", textContent: t.eligibilityCriteria || "Not given." }),
      t.eligibilityTruncated ? Dom.el("p", { className: "notice", textContent: "Shortened here. Read the full criteria on ClinicalTrials.gov." }) : null,
      Dom.el("h3", { textContent: `Trial sites (${t.siteCount})` }),
      sites,
      Dom.el("button", { type: "button", className: "btn", textContent: this.shortlist.some((i) => i.nctId === t.nctId) ? "On shortlist ✓" : "Add to shortlist", dataset: { action: "add", id: t.nctId } }),
    );
    box.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  renderShortlist() {
    const list = TrialScoutPage.byId("shortlist");
    const count = TrialScoutPage.byId("shortlist-count");
    if (count) count.textContent = String(this.shortlist.length);
    if (!list) return;
    Dom.clear(list);
    if (this.shortlist.length === 0) {
      list.append(Dom.el("li", { className: "empty", textContent: "No trials yet. Add trials from the results." }));
    }
    for (const i of this.shortlist) {
      list.append(Dom.el("li", {}, [
        Dom.el("a", { href: i.link, target: "_blank", rel: "noopener", textContent: i.nctId }),
        ` ${i.title} `,
        Dom.el("button", { type: "button", className: "link-btn", textContent: "Remove", dataset: { action: "remove", id: i.nctId } }),
      ]));
    }
    if (this.lastSearch) this.renderResults();
  }

  renderSheet() {
    const box = TrialScoutPage.byId("sheet");
    if (!box) return;
    Dom.clear(box);
    box.hidden = false;
    box.append(
      Dom.el("h2", { id: "sheet-heading", textContent: "Trials to discuss with my hematologist" }),
      Dom.el("p", { className: "trial-meta", textContent: `Prepared on ${new Date().toISOString().slice(0, 10)} with TrialScout. Information only, not medical advice.` }),
      Dom.el("ol", {}, this.shortlist.map((i) => Dom.el("li", {}, [
        Dom.el("strong", { textContent: `${i.nctId} ` }), i.title,
        Dom.el("br"), `${TrialScoutPage.label(TrialScoutPage.STATUS_LABELS, i.status)} · ${i.link}`,
      ]))),
      Dom.el("h3", { textContent: "Questions to ask" }),
      Dom.el("ul", {}, TrialScoutPage.QUESTIONS.map((q) => Dom.el("li", { textContent: q }))),
      Dom.el("div", { className: "card-actions no-print" }, [
        Dom.el("button", { type: "button", className: "btn", textContent: "Print", dataset: { action: "print" } }),
        Dom.el("button", { type: "button", className: "btn ghost", textContent: "Close", dataset: { action: "close-sheet" } }),
      ]),
    );
    box.scrollIntoView?.({ behavior: "smooth", block: "start" });
  }

  // ---------- wiring ----------

  /**
   * Connect the page's own form and buttons to the same operations the assistant uses.
   */
  wire() {
    const form = document.getElementById("search-form");
    const select = form?.condition;
    if (select) {
      for (const [id, name] of Object.entries(TrialsApi.CONDITIONS)) {
        select.insertBefore(Dom.el("option", { value: id, textContent: name[0].toUpperCase() + name.slice(1) }), select.lastElementChild);
      }
      select.value = "cll";
    }
    form?.conditionText?.addEventListener("input", () => {
      if (form.conditionText.value.trim()) form.condition.value = "other";
    });
    form?.condition?.addEventListener("change", () => {
      if (form.condition.value !== "other") form.conditionText.value = "";
    });
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      // A diagnosis typed by hand wins over the list, so "CMML" typed while CLL is selected searches CMML.
      const typed = form.conditionText.value.trim();
      const condition = typed || (form.condition.value === "other" ? "" : form.condition.value);
      this.search({
        condition, keyword: form.keyword.value, country: form.country.value,
        phase: form.phase.value, status: form.status.value,
      }).catch(() => this.renderMessage("ClinicalTrials.gov did not answer. Try again in a moment."));
    });
    document.addEventListener("click", (event) => {
      const button = event.target.closest?.("[data-action]");
      if (!button) return;
      const { action, id } = button.dataset;
      const fail = () => this.renderMessage("ClinicalTrials.gov did not answer. Try again in a moment.");
      if (action === "details") this.openDetails(id).catch(fail);
      if (action === "add") this.addToShortlist(id).catch(fail);
      if (action === "remove") this.removeFromShortlist(id);
      if (action === "more") this.searchMore().catch(fail);
      if (action === "sheet") {
        const r = this.openDiscussionSheet();
        if (!r.ok) this.renderMessage(r.reason);
      }
      if (action === "print") globalThis.print?.();
      if (action === "close-details") { this.details = null; document.getElementById("details").hidden = true; }
      if (action === "close-sheet") { this.sheetOpen = false; document.getElementById("sheet").hidden = true; }
    });
    this.renderShortlist();
  }
}

/**
 * The module's export: the page object both the page and the assistant use.
 */
export class App {
  static page = new TrialScoutPage();
}

if (typeof document !== "undefined" && document.getElementById?.("search-form")) {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.wire());
  } else {
    App.page.wire();
  }
}
