// Registers TrialScout's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object js/app.js exports, so the
// assistant and the page's own buttons share one set of rules.
import { App } from "./js/app.js";
import { TrialsApi } from "./js/trials-api.js";

/**
 * Describes the TrialScout page's operations as actions the agents can call.
 *
 * Operations refuse bad input by returning {ok: false, reason} and change nothing then.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register(SiteActions.pageStateAction());
    actions.register(SiteActions.searchAction());
    actions.register(SiteActions.detailsAction());
    actions.register(SiteActions.addAction());
    actions.register(SiteActions.removeAction());
    actions.register(SiteActions.sheetAction());
  }

  static pageStateAction() {
    return {
      name: "get_page_state",
      description: "Read what TrialScout is, its data source, privacy, what it cannot do, the condition shortcuts, the latest search shown on the page, the trial open in details, and the visitor's shortlist. Changes nothing. Call it before answering about the shortlist or the site, and again in each turn that needs it: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static searchAction() {
    return {
      name: "search_trials",
      description: "Search live ClinicalTrials.gov records and show the results on the page. Call it when the visitor asks for trials. Returns the total, up to pageSize summaries (NCT id, title, status, phases, conditions, interventions, age limits, countries, sites in the asked country, link) or ok false with a reason. The site does not check the visitor's age, diagnosis details or earlier treatment against a trial: say which limits to discuss with the doctor.",
      effect: "read",
      inputSchema: TrialsApi.searchSchema(),
      execute: (args) => App.page.search(args),
    };
  }

  static detailsAction() {
    return {
      name: "get_trial_details",
      description: "Read one trial's summary, full eligibility criteria as written, age and sex limits and up to 15 sites, and open it on the page. Call it before explaining who can join a trial. Returns ok false when the NCT number is unknown.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["nctId"],
        properties: {
          nctId: { type: "string", minLength: 11, maxLength: 11, description: "The NCT number, such as NCT05645107." },
          country: { type: "string", maxLength: 60, description: "Optional country in English whose sites to list first." },
        },
      },
      execute: (args) => App.page.openDetails(args.nctId, args.country || ""),
    };
  }

  static addAction() {
    return {
      name: "add_to_shortlist",
      description: "Call it only when the visitor asks to save a trial. Adds one trial, by NCT number, to the shortlist kept in this browser. Returns the shortlist, or ok false with a reason. The visitor can remove it again.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["nctId"],
        properties: { nctId: { type: "string", minLength: 11, maxLength: 11, description: "The NCT number." } },
      },
      execute: (args) => App.page.addToShortlist(args.nctId),
    };
  }

  static removeAction() {
    return {
      name: "remove_from_shortlist",
      description: "Call it only when the visitor asks to remove a trial from the shortlist. Returns the shortlist, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["nctId"],
        properties: { nctId: { type: "string", minLength: 11, maxLength: 11, description: "The NCT number." } },
      },
      execute: (args) => App.page.removeFromShortlist(args.nctId),
    };
  }

  static sheetAction() {
    return {
      name: "open_discussion_sheet",
      description: "Call it only when the visitor asks for a sheet or summary for their doctor. Shows a printable sheet of the shortlisted trials with questions to ask the hematologist. Returns its trials and questions, or ok false when the shortlist is empty.",
      effect: "write",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.openDiscussionSheet(),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
