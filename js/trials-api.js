// TrialScout data module: reads public study records from the ClinicalTrials.gov API v2.
// It has no page code, so both the page (js/app.js) and the action bridge
// (bridge/bridge-actions.js) can import it.

/**
 * Queries ClinicalTrials.gov and turns its study records into short, plain summaries.
 *
 * Every method returns {ok: true, ...} with data, or {ok: false, reason} when the input
 * is not usable. Network failures throw, so the caller can report an unknown outcome.
 */
export class TrialsApi {
  static BASE = "https://clinicaltrials.gov/api/v2/studies";
  static PUBLIC_RECORD = "https://clinicaltrials.gov/study/";

  /** Blood conditions the page offers as shortcuts, keyed by short id. */
  static CONDITIONS = {
    aml: "acute myeloid leukemia",
    all: "acute lymphoblastic leukemia",
    cll: "chronic lymphocytic leukemia",
    cml: "chronic myeloid leukemia",
    cmml: "chronic myelomonocytic leukemia",
    mds: "myelodysplastic syndromes",
    mf: "myelofibrosis",
    pv: "polycythemia vera",
    et: "essential thrombocythemia",
    mm: "multiple myeloma",
    hl: "hodgkin lymphoma",
    nhl: "non-hodgkin lymphoma",
    aa: "aplastic anemia",
    scd: "sickle cell disease",
    gvhd: "graft versus host disease",
  };

  static PHASES = ["EARLY_PHASE1", "PHASE1", "PHASE2", "PHASE3", "PHASE4"];
  static STATUSES = ["RECRUITING", "NOT_YET_RECRUITING", "ACTIVE_NOT_RECRUITING", "COMPLETED"];
  static SEARCH_FIELDS = [
    "NCTId", "BriefTitle", "OverallStatus", "Phase", "Condition", "InterventionName",
    "LocationCountry", "LocationCity", "LocationFacility", "MinimumAge", "MaximumAge",
    "LeadSponsorName", "LastUpdatePostDate",
  ].join(",");
  static DETAIL_FIELDS = [
    "NCTId", "BriefTitle", "BriefSummary", "OverallStatus", "Phase", "Condition",
    "InterventionName", "EligibilityCriteria", "Sex", "MinimumAge", "MaximumAge",
    "HealthyVolunteers", "LeadSponsorName", "LocationFacility", "LocationCity",
    "LocationCountry", "LocationStatus", "LastUpdatePostDate",
  ].join(",");
  static MAX_CRITERIA_CHARS = 4500;
  static NCT_PATTERN = /^NCT\d{8}$/;

  /** The input schema for a search, shared by the page action and the bridge. */
  static searchSchema() {
    return {
      type: "object",
      additionalProperties: false,
      required: ["condition"],
      properties: {
        condition: {
          type: "string",
          maxLength: 120,
          description: `A short id (${Object.keys(TrialsApi.CONDITIONS).join(", ")}) or the condition's name in English. Translate the visitor's words to English first.`,
        },
        keyword: { type: "string", maxLength: 120, description: "Optional English keyword, such as a drug, CAR-T or transplant." },
        country: { type: "string", maxLength: 60, description: "Optional country name in English, such as Poland." },
        phase: { type: "string", enum: TrialsApi.PHASES, description: "Optional phase." },
        status: { type: "string", enum: ["OPEN", ...TrialsApi.STATUSES], description: "OPEN (default) means recruiting or opening soon." },
        pageSize: { type: "integer", minimum: 1, maximum: 20, description: "How many to show, default 8." },
      },
    };
  }

  /**
   * Search studies.
   *
   * :param params: {condition, keyword, country, phase, status, pageSize, pageToken}.
   *   condition is a short id from CONDITIONS or free text in English.
   * :return: A promise of {ok, query, totalCount, nextPageToken, trials} or {ok: false, reason}.
   */
  static async search(params = {}) {
    const query = TrialsApi.normalizeSearch(params);
    if (!query.ok) {
      return query;
    }
    const url = new URL(TrialsApi.BASE);
    url.searchParams.set("query.cond", query.condition);
    if (query.keyword) url.searchParams.set("query.term", query.keyword);
    if (query.country) url.searchParams.set("query.locn", query.country);
    url.searchParams.set("filter.overallStatus", query.status === "OPEN"
      ? "RECRUITING|NOT_YET_RECRUITING" : query.status);
    if (query.phase) url.searchParams.set("filter.advanced", `AREA[Phase]${query.phase}`);
    url.searchParams.set("pageSize", String(query.pageSize));
    url.searchParams.set("countTotal", "true");
    url.searchParams.set("fields", TrialsApi.SEARCH_FIELDS);
    if (query.pageToken) url.searchParams.set("pageToken", query.pageToken);
    const data = await TrialsApi.getJson(url);
    const trials = (data.studies || []).map((study) => TrialsApi.summarize(study, query.country));
    return {
      ok: true,
      query: {
        condition: query.condition, keyword: query.keyword || null, country: query.country || null,
        phase: query.phase || null, status: query.status,
      },
      totalCount: typeof data.totalCount === "number" ? data.totalCount : trials.length,
      nextPageToken: data.nextPageToken || null,
      trials,
      source: "ClinicalTrials.gov (U.S. National Library of Medicine), live query",
    };
  }

  /**
   * Check and clean search parameters.
   *
   * :param params: The raw parameters.
   * :return: {ok: true, ...clean} or {ok: false, reason}.
   */
  static normalizeSearch(params) {
    const raw = String(params.condition || "").trim();
    const condition = TrialsApi.CONDITIONS[raw.toLowerCase()] || raw;
    if (condition.length < 3) {
      return { ok: false, reason: "Give a condition, such as chronic lymphocytic leukemia, in English." };
    }
    if (condition.length > 120) {
      return { ok: false, reason: "The condition is too long. Use a short name in English." };
    }
    const status = params.status || "OPEN";
    if (status !== "OPEN" && !TrialsApi.STATUSES.includes(status)) {
      return { ok: false, reason: `Unknown status ${status}.` };
    }
    const phase = params.phase || "";
    if (phase && !TrialsApi.PHASES.includes(phase)) {
      return { ok: false, reason: `Unknown phase ${phase}.` };
    }
    const pageSize = Math.min(Math.max(Number(params.pageSize) || 8, 1), 20);
    return {
      ok: true,
      condition,
      keyword: String(params.keyword || "").trim().slice(0, 120),
      country: String(params.country || "").trim().slice(0, 60),
      phase,
      status,
      pageSize,
      pageToken: params.pageToken ? String(params.pageToken).slice(0, 200) : "",
    };
  }

  /**
   * Read one study in detail.
   *
   * :param nctId: The ClinicalTrials.gov identifier, such as NCT05645107.
   * :param country: Optional country whose sites to list first.
   * :return: A promise of {ok, trial} or {ok: false, reason}.
   */
  static async details(nctId, country = "") {
    const id = String(nctId || "").trim().toUpperCase();
    if (!TrialsApi.NCT_PATTERN.test(id)) {
      return { ok: false, reason: "An NCT number has NCT and 8 digits, such as NCT05645107." };
    }
    const url = new URL(`${TrialsApi.BASE}/${id}`);
    url.searchParams.set("fields", TrialsApi.DETAIL_FIELDS);
    let data;
    try {
      data = await TrialsApi.getJson(url);
    } catch (error) {
      if (String(error.message).includes("404")) {
        return { ok: false, reason: `ClinicalTrials.gov has no study ${id}.` };
      }
      throw error;
    }
    const base = TrialsApi.summarize(data, country);
    const p = data.protocolSection || {};
    const criteria = p.eligibilityModule?.eligibilityCriteria || "";
    const locations = p.contactsLocationsModule?.locations || [];
    const wanted = country.toLowerCase();
    const sorted = [...locations].sort((a, b) => Number((b.country || "").toLowerCase() === wanted)
      - Number((a.country || "").toLowerCase() === wanted));
    return {
      ok: true,
      trial: {
        ...base,
        summary: (p.descriptionModule?.briefSummary || "").slice(0, 1500),
        sex: p.eligibilityModule?.sex || null,
        healthyVolunteers: p.eligibilityModule?.healthyVolunteers ?? null,
        eligibilityCriteria: criteria.slice(0, TrialsApi.MAX_CRITERIA_CHARS),
        eligibilityTruncated: criteria.length > TrialsApi.MAX_CRITERIA_CHARS,
        sites: sorted.slice(0, 15).map((loc) => ({
          facility: loc.facility || null, city: loc.city || null,
          country: loc.country || null, status: loc.status || null,
        })),
        siteCount: locations.length,
      },
    };
  }

  /**
   * Turn one study record into a short summary.
   *
   * :param study: The API's study object.
   * :param country: Optional country to count sites in.
   * :return: The summary.
   */
  static summarize(study, country = "") {
    const p = study.protocolSection || {};
    const id = p.identificationModule?.nctId || "";
    const locations = p.contactsLocationsModule?.locations || [];
    const countries = [...new Set(locations.map((loc) => loc.country).filter(Boolean))];
    const wanted = country.toLowerCase();
    const local = wanted ? locations.filter((loc) => (loc.country || "").toLowerCase() === wanted) : [];
    return {
      nctId: id,
      title: p.identificationModule?.briefTitle || "",
      status: p.statusModule?.overallStatus || null,
      phases: p.designModule?.phases || [],
      conditions: (p.conditionsModule?.conditions || []).slice(0, 6),
      interventions: (p.armsInterventionsModule?.interventions || []).map((i) => i.name).slice(0, 5),
      minimumAge: p.eligibilityModule?.minimumAge || null,
      maximumAge: p.eligibilityModule?.maximumAge || null,
      sponsor: p.sponsorCollaboratorsModule?.leadSponsor?.name || null,
      lastUpdated: p.statusModule?.lastUpdatePostDateStruct?.date || null,
      countries: countries.slice(0, 12),
      countryCount: countries.length,
      sitesInCountry: wanted ? local.length : null,
      citiesInCountry: wanted ? [...new Set(local.map((loc) => loc.city).filter(Boolean))].slice(0, 8) : [],
      link: id ? `${TrialsApi.PUBLIC_RECORD}${id}` : null,
    };
  }

  /**
   * GET a URL and parse JSON.
   *
   * :param url: The URL.
   * :return: A promise of the parsed body.
   * :raises Error: When the API answers with an error status.
   */
  static async getJson(url) {
    const response = await fetch(url, { headers: { Accept: "application/json" } });
    if (!response.ok) {
      throw new Error(`ClinicalTrials.gov answered ${response.status}.`);
    }
    return response.json();
  }
}
