// TrialScout's public facts about itself. No page code: the page and the bridge both use it.

/**
 * The facts the site states about itself, as plain data.
 */
export class SiteFacts {
  /**
   * Return the facts.
   *
   * :return: The facts.
   */
  static facts() {
    return {
      about: "TrialScout helps patients, families and doctors find clinical trials for blood cancers and other blood disorders, using live public records from ClinicalTrials.gov.",
      dataSource: { name: "ClinicalTrials.gov, U.S. National Library of Medicine", link: "https://clinicaltrials.gov/" },
      notMedicalAdvice: "TrialScout gives information, not medical advice. Only the trial team decides who can join, after screening. Discuss any trial with your treating hematologist.",
      privacy: "Searches go to ClinicalTrials.gov. The shortlist stays in this browser. The assistant sends your messages and the data it reads to the AI provider you choose.",
      cannotDo: [
        "decide or promise eligibility", "enroll anyone in a trial or contact trial teams",
        "recommend a treatment or interpret test results", "show trials missing from ClinicalTrials.gov",
        "translate official trial documents with legal validity", "store medical records",
      ],
      siteLink: new URL("../index.html", import.meta.url).href,
      builtBy: "Built for the Open Agentic Web Challenge by a hematologist and transplant physician from Ukraine, with AI assistance.",
    };
  }
}
