export interface NewHireStep {
  id: string;
  label: string;
  details?: string;
  note?: string;
  links?: Array<{ label: string; url: string }>;
}

export interface NewHireSection {
  id: string;
  title: string;
  subtitle?: string;
  steps: NewHireStep[];
  footerNote?: string;
}

export const NEW_HIRE_SECTIONS: NewHireSection[] = [
  {
    id: "section_1_adult",
    title: "Section 1 — Details on New Adult Registration",
    subtitle: "For the parents who are currently not a BSA member",
    steps: [
      {
        id: "adult_1_account",
        label: "1) Create a new account for the adult at my.scouting.org",
        links: [{ label: "https://my.scouting.org/", url: "https://my.scouting.org/" }],
      },
      {
        id: "adult_2_syt",
        label:
          "2) Complete the Safeguarding Youth Training (SYT) (previously called Youth Protection Training) and get the Certificate",
        details:
          "Log in to https://my.scouting.org/ with your individual adult account (created in step #1) to start SYT.",
        note: "Note: SYT must be completed before proceeding to online application in step #3.",
        links: [{ label: "https://my.scouting.org/", url: "https://my.scouting.org/" }],
      },
      {
        id: "adult_3_application",
        label:
          "3) Complete the online application for Adult members to join Troop 103 and forward the invoice to the Membership team (radhika.shyam@gmail.com, deepshank@hotmail.com)",
        note: "Note: During Adult payment, please UNCHECK the Scout Life magazine subscription as this would be checked for your scout and paid during the scout's registration.",
        links: [
          {
            label: "Adult Online Application",
            url: "https://my.scouting.org/VES/OnlineReg/1.0.0/?tu=UF-MB-023taa0103",
          },
        ],
      },
      {
        id: "adult_4_medical",
        label:
          "4) Medical Form A, B (2 pages) for adults — Print and bring the completed, signed hard copy to the next weekly scout meeting",
        details:
          "We'll collect Form C later as it needs a physician's sign (needed when signing up for summer camp). Complete medical forms A (1 page) and B (2 pages).",
        note: "Note: TDAP vaccine validity should be until the end of Dec 2026. If not, kindly get it updated.",
        links: [
          {
            label: "BSA Medical Form A & B (PDF)",
            url: "https://filestore.scouting.org/filestore/HealthSafety/pdf/680-001_ABC.pdf",
          },
        ],
      },
      {
        id: "adult_5_insurance",
        label:
          "5) Copy of medical insurance for adult (both sides) — Print and bring the hard copy to the next weekly scout meeting",
      },
      {
        id: "adult_6a_ab506",
        label:
          "6a) Complete California Law AB 506 Mandated Reporter Training (Zip code: 94539, Local Council: Golden Gate Area Council)",
        details:
          "Once adults complete the training, the certificate will be automatically recorded—no need to upload it elsewhere.",
        links: [
          {
            label: "https://mandatedreportertraining.com/bsa/",
            url: "https://mandatedreportertraining.com/bsa/",
          },
        ],
      },
      {
        id: "adult_6b_livescan",
        label:
          "6b) Live Scan Background Check — Schedule and complete fingerprinting on your own once 6a is completed",
      },
      {
        id: "adult_7_committee",
        label:
          "7) TROOP / TEAM COMMITTEE CHAIR & COMMITTEE TRAINING Certificate — Complete all 3 courses and print the certificate",
        details:
          "Login to my.scouting.org → My Training → Training Center → Scouts BSA link → Select Scouts BSA - Troop Committee Training → Complete all 3 courses → Print the certificate.",
      },
    ],
  },
  {
    id: "section_2_scout",
    title: "Section 2 — New Scout Registration",
    steps: [
      {
        id: "scout_1_account",
        label: "1) Create a new account for the scout in my.scouting.org",
        links: [{ label: "https://my.scouting.org/", url: "https://my.scouting.org/" }],
      },
      {
        id: "scout_2_application",
        label:
          "2) Complete the online application for Scout to join Troop 103 and forward the invoice to the Membership team (deepshank@hotmail.com)",
        note: "Note: During new scout payment, the Scout Life magazine subscription would be checked for your scout and must be paid during the scout's registration.",
        links: [
          {
            label: "Scout Online Application",
            url: "https://my.scouting.org/VES/OnlineReg/1.0.0/?tu=UF-MB-023taa0103",
          },
        ],
      },
      {
        id: "scout_3_dues",
        label:
          "3) Pay BSA & Council fees online; pay Troop dues ($150/year) via check payable to 'Troop 103 BSA' (write scout name in memo)",
      },
      {
        id: "scout_4_medical",
        label:
          "4) Medical Form A, B (2 pages) for scout — Print and bring the hard copy to the next weekly scout meeting for the Membership team",
        details:
          "We'll collect Form C later as it needs a physician's sign (needed for summer camp). Complete medical forms A (1 page) and B (2 pages).",
        note: "Note: TDAP vaccine validity should be until the end of Dec 2026. If not, kindly get it updated.",
        links: [
          {
            label: "BSA Medical Form A & B (PDF)",
            url: "https://filestore.scouting.org/filestore/HealthSafety/pdf/680-001_ABC.pdf",
          },
        ],
      },
      {
        id: "scout_5_insurance",
        label:
          "5) Copy of medical insurance (both sides) — Print and bring the hard copy to the next weekly scout meeting for the Membership team",
      },
      {
        id: "scout_6_otc_med",
        label:
          "6) Complete the Over the counter medication form — Print and bring the hard copy to the weekly scout meeting for the Membership team",
      },
      {
        id: "scout_7_uniform_shirt",
        label:
          "7i) Uniform: Boy Scout Shirt (Golden Gate Area Council patch might be part of some shirts; if not, purchase separately)",
        note: "Tip: Buy a size or 2 bigger than the current size for Shirt and Pant as the scouts grow up fast.",
        links: [
          {
            label: "ScoutShop.org",
            url: "https://www.scoutshop.org/",
          },
        ],
      },
      {
        id: "scout_7_uniform_pants",
        label: "7ii) Uniform: Boy Scout Pants",
      },
      {
        id: "scout_7_uniform_hat",
        label: "7iii) Uniform: Boy Scout Hat",
      },
      {
        id: "scout_7_uniform_socks",
        label: "7iv) Uniform: Boy Scout Socks",
      },
      {
        id: "scout_7_uniform_belt",
        label: "7v) Uniform: Boy Scout Belt",
      },
      {
        id: "scout_7_uniform_book",
        label:
          "7vi) Uniform: Boy Scout book & book cover (book cover is not mandatory but helps keep the book from ripping apart)",
      },
      {
        id: "scout_7_uniform_sash",
        label:
          "7vii) Uniform: Sash (Scouts need this to patch merit badges they complete; can be bought later)",
      },
      {
        id: "scout_7_uniform_sash_pin",
        label: "7viii) Uniform: Sash pin (Can be bought later)",
      },
    ],
    footerNote:
      "Note: Troop 103 will provide a Neck-kerchief, slider, Troop 103 patch, Shoulder Loop (green epaulets), and Troop T-shirt as part of the welcome package for the new scout.",
  },
];

export const ALL_NEW_HIRE_STEP_IDS: string[] = NEW_HIRE_SECTIONS.flatMap((s) =>
  s.steps.map((st) => st.id)
);
