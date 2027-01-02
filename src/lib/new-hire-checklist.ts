export interface MembershipContact {
  name: string;
  email: string;
  note?: string;
}

export const MEMBERSHIP_TEAM_CONTACTS: MembershipContact[] = [
  {
    name: "Radhika Shyam",
    email: "radhika.shyam@gmail.com",
    note: "Adult & Troop Membership",
  },
  {
    name: "Deepa Shankar",
    email: "deepshank@hotmail.com",
    note: "Adult & Scout Membership",
  },
];

export interface NewHireStep {
  id: string;
  label: string;
  details?: string;
  note?: string;
  recommendedFileName?: string;
  driveSubfolder?: "Adult Registration" | "Scout Registration";
  mentionsMembershipTeam?: boolean;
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
    id: "section_0_drive",
    title: "Google Drive Folder Setup",
    subtitle: "Create your shared onboarding folder before uploading documents",
    steps: [
      {
        id: "drive_1_setup",
        label:
          'Create a Google Drive folder for your family, add two sub-folders named "Adult Registration" and "Scout Registration", and share access with the Membership Team',
        details:
          'Inside your main Google Drive folder (e.g. "<Scout Name> - Troop 103 Registration"), create two sub-folders: "Adult Registration" and "Scout Registration". Share the main folder with Editor or Viewer access to the Membership Team listed at the top.',
        mentionsMembershipTeam: true,
      },
    ],
  },
  {
    id: "section_1_adult",
    title: "Section 1 — Adult Registration",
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
          "2) Complete the Safeguarding Youth Training (SYT) (previously called Youth Protection Training) and save the Certificate",
        details:
          "Log in to https://my.scouting.org/ with your individual adult account (created in step #1) to start SYT. Upload the certificate to your Google Drive folder.",
        note: "Note: SYT must be completed before proceeding to online application in step #3.",
        recommendedFileName: "Adult_SYT_Certificate.pdf",
        driveSubfolder: "Adult Registration",
        links: [{ label: "https://my.scouting.org/", url: "https://my.scouting.org/" }],
      },
      {
        id: "adult_3_application",
        label:
          "3) Complete the online application for Adult members to join Troop 103 and forward/upload the invoice for the Membership Team",
        note: "Note: During Adult payment, please UNCHECK the Scout Life magazine subscription as this would be checked for your scout and paid during the scout's registration.",
        recommendedFileName: "Adult_Application_Invoice.pdf",
        driveSubfolder: "Adult Registration",
        mentionsMembershipTeam: true,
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
          "4) Medical Form A, B (2 pages) for adults — Complete, sign, upload a scan, and bring the hard copy to the next weekly scout meeting",
        details:
          "We'll collect Form C later as it needs a physician's sign (needed when signing up for summer camp). Complete medical forms A (1 page) and B (2 pages).",
        note: "Note: TDAP vaccine validity should be until the end of Dec 2026. If not, kindly get it updated.",
        recommendedFileName: "Adult_Medical_Form_AB.pdf",
        driveSubfolder: "Adult Registration",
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
          "5) Copy of medical insurance for adult (both sides) — Upload a scan and bring the hard copy to the next weekly scout meeting",
        recommendedFileName: "Adult_Insurance_Card.pdf",
        driveSubfolder: "Adult Registration",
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
          "7) TROOP / TEAM COMMITTEE CHAIR & COMMITTEE TRAINING Certificate — Complete all 3 courses, upload & print the certificate",
        details:
          "Login to my.scouting.org → My Training → Training Center → Scouts BSA link → Select Scouts BSA - Troop Committee Training → Complete all 3 courses → Print & upload the certificate.",
        recommendedFileName: "Adult_Troop_Committee_Certificate.pdf",
        driveSubfolder: "Adult Registration",
      },
    ],
  },
  {
    id: "section_2_scout",
    title: "Section 2 — Scout Registration",
    steps: [
      {
        id: "scout_0_info",
        label: "0) Enter Scout's Name & Email",
        details: "Provide the joining Scout's full name and email address.",
      },
      {
        id: "scout_1_account",
        label: "1) Create a new account for the scout in my.scouting.org",
        links: [{ label: "https://my.scouting.org/", url: "https://my.scouting.org/" }],
      },
      {
        id: "scout_2_application",
        label:
          "2) Complete the online application for Scout to join Troop 103 and forward/upload the invoice for the Membership Team",
        note: "Note: During new scout payment, the Scout Life magazine subscription would be checked for your scout and must be paid during the scout's registration.",
        recommendedFileName: "Scout_Application_Invoice.pdf",
        driveSubfolder: "Scout Registration",
        mentionsMembershipTeam: true,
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
          "4) Medical Form A, B (2 pages) for scout — Upload a scan and bring the hard copy to the next weekly scout meeting for the Membership Team",
        details:
          "We'll collect Form C later as it needs a physician's sign (needed for summer camp). Complete medical forms A (1 page) and B (2 pages).",
        note: "Note: TDAP vaccine validity should be until the end of Dec 2026. If not, kindly get it updated.",
        recommendedFileName: "Scout_Medical_Form_AB.pdf",
        driveSubfolder: "Scout Registration",
        mentionsMembershipTeam: true,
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
          "5) Copy of medical insurance (both sides) — Upload a scan and bring the hard copy to the next weekly scout meeting for the Membership Team",
        recommendedFileName: "Scout_Insurance_Card.pdf",
        driveSubfolder: "Scout Registration",
        mentionsMembershipTeam: true,
      },
      {
        id: "scout_6_otc_med",
        label:
          "6) Complete the Over the counter medication form — Upload a scan and bring the hard copy to the weekly scout meeting for the Membership Team",
        recommendedFileName: "Scout_OTC_Medication_Form.pdf",
        driveSubfolder: "Scout Registration",
        mentionsMembershipTeam: true,
      },
    ],
  },
  {
    id: "section_3_purchases",
    title: "Section 3 — Purchases (Scout Uniform & Items)",
    subtitle: "Items to purchase from Scout shops",
    steps: [
      {
        id: "scout_7_uniform_shirt",
        label:
          "i) Boy Scout Shirt (Golden Gate Area Council patch might be part of some shirts; if not, purchase separately)",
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
        label: "ii) Boy Scout Pants",
      },
      {
        id: "scout_7_uniform_hat",
        label: "iii) Boy Scout Hat",
      },
      {
        id: "scout_7_uniform_socks",
        label: "iv) Boy Scout Socks",
      },
      {
        id: "scout_7_uniform_belt",
        label: "v) Boy Scout Belt",
      },
      {
        id: "scout_7_uniform_book",
        label:
          "vi) Boy Scout book & book cover (book cover is not mandatory but helps keep the book from ripping apart)",
      },
      {
        id: "scout_7_uniform_sash",
        label:
          "vii) Sash (Scouts need this to patch merit badges they complete; can be bought later)",
      },
      {
        id: "scout_7_uniform_sash_pin",
        label: "viii) Sash pin (Can be bought later)",
      },
    ],
    footerNote:
      "Note: Troop 103 will provide a Neck-kerchief, slider, Troop 103 patch, Shoulder Loop (green epaulets), and Troop T-shirt as part of the welcome package for the new scout.",
  },
];

export const ALL_NEW_HIRE_STEP_IDS: string[] = NEW_HIRE_SECTIONS.flatMap((s) =>
  s.steps.map((st) => st.id)
);
