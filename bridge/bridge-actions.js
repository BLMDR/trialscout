// The reads TrialScout shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls TrialScout, the bridge loads this module in a hidden frame on TrialScout's origin.
// It imports only the data modules: no page code, and nothing that belongs to one visitor,
// such as the shortlist.
import { TrialsApi } from "../js/trials-api.js";
import { SiteFacts } from "../js/site-facts.js";

/**
 * Shares TrialScout's public reads with every agent site.
 *
 * Every read returns only public data that the page also shows: ClinicalTrials.gov
 * records and the site's own facts. So each read is open to every site ("*").
 */
class BridgeActions {
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(BridgeActions.pageStateAction());
    actions.register(BridgeActions.searchAction());
    actions.register(BridgeActions.detailsAction());
  }

  static pageStateAction() {
    return {
      name: "get_page_state",
      description: "Read what TrialScout is, its data source, privacy, what it cannot do and the condition shortcuts, with the site's link. Changes nothing. Call it before answering about the site.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => ({
        today: new Date().toISOString().slice(0, 10),
        facts: SiteFacts.facts(),
        conditionShortcuts: TrialsApi.CONDITIONS,
      }),
    };
  }

  static searchAction() {
    return {
      name: "search_trials",
      description: "Search live ClinicalTrials.gov records. Returns the total and up to pageSize summaries (NCT id, title, status, phases, conditions, interventions, age limits, countries, sites in the asked country, link) or ok false with a reason. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: TrialsApi.searchSchema(),
      execute: (args) => TrialsApi.search(args),
    };
  }

  static detailsAction() {
    return {
      name: "get_trial_details",
      description: "Read one trial's summary, full eligibility criteria as written, age and sex limits and up to 15 sites. Changes nothing. Returns ok false when the NCT number is unknown.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["nctId"],
        properties: {
          nctId: { type: "string", minLength: 11, maxLength: 11, description: "The NCT number, such as NCT05645107." },
          country: { type: "string", maxLength: 60, description: "Optional country in English whose sites to list first." },
        },
      },
      execute: (args) => TrialsApi.details(args.nctId, args.country || ""),
    };
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
