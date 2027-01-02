export type RsvpFieldType =
  | "text"
  | "email"
  | "tel"
  | "number"
  | "textarea"
  | "select"
  | "section";

export interface RsvpField {
  id: string;
  label: string;
  type: RsvpFieldType;
  required: boolean;
  options?: string[];
  placeholder?: string;
  helperText?: string;
}

export interface RsvpFormConfig {
  enabled: boolean;
  title: string;
  instructions: string;
  fields: RsvpField[];
}

export interface OutingDetails {
  scoutLeader: string;
  adultLeader: string;
  eventLabel: string;
  permissionSlipDeadline: string;
  summary: string;
  locationAddress?: string;
  googleMapsUrl?: string;
}

export interface PatrolMenuItem {
  id: string;
  category: "Dinner" | "Breakfast";
  name: string;
  ingredients: string[];
}

export const PATROL_MENU_OPTIONS: Record<
  "Dinner" | "Breakfast",
  Array<{ name: string; ingredients: string[] }>
> = {
  Dinner: [
    {
      name: "Tacos / Fajitas",
      ingredients: [
        "Ground beef or chicken",
        "Taco seasoning",
        "Tortillas",
        "Shredded cheese",
        "Lettuce & tomatoes",
        "Salsa & sour cream",
      ],
    },
    {
      name: "Spaghetti & Meatballs",
      ingredients: [
        "Spaghetti pasta",
        "Marinara sauce",
        "Meatballs",
        "Parmesan cheese",
        "Garlic bread",
      ],
    },
    {
      name: "Campfire Burgers & Hot Dogs",
      ingredients: [
        "Beef patties & hot dogs",
        "Burger & hot dog buns",
        "Cheddar slices",
        "Ketchup, mustard & relish",
        "Chips",
      ],
    },
    {
      name: "Chili & Cornbread",
      ingredients: [
        "Kidney & black beans",
        "Ground beef or veggie crumbles",
        "Diced tomatoes",
        "Chili seasoning",
        "Cornbread mix",
      ],
    },
    {
      name: "Mac & Cheese with Grilled Chicken",
      ingredients: [
        "Elbow macaroni",
        "Cheddar cheese sauce",
        "Milk & butter",
        "Grilled chicken strips",
      ],
    },
    {
      name: "Foil Packet Chicken & Veggies",
      ingredients: [
        "Chicken breast",
        "Diced potatoes & carrots",
        "Bell peppers & onions",
        "Olive oil & seasoning",
      ],
    },
  ],
  Breakfast: [
    {
      name: "Pancakes & Sausage",
      ingredients: [
        "Pancake mix",
        "Maple syrup",
        "Butter",
        "Breakfast sausage links",
        "Milk or water",
      ],
    },
    {
      name: "Scrambled Eggs & Bacon",
      ingredients: [
        "Eggs",
        "Bacon strips",
        "Shredded cheese",
        "Butter, salt & pepper",
        "Toast",
      ],
    },
    {
      name: "Breakfast Burritos",
      ingredients: [
        "Flour tortillas",
        "Scrambled eggs",
        "Sausage or bacon",
        "Hash browns",
        "Cheddar cheese & salsa",
      ],
    },
    {
      name: "Oatmeal & Fresh Fruit",
      ingredients: [
        "Rolled oats",
        "Brown sugar & cinnamon",
        "Bananas & berries",
        "Milk",
      ],
    },
    {
      name: "Bagels, Cream Cheese & Fruit",
      ingredients: [
        "Assorted bagels",
        "Cream cheese & jam",
        "Apples & oranges",
      ],
    },
  ],
};

export interface PatrolFoodAssignment {
  id: string;
  scoutId: string;
  scoutName: string;
  meal: "Dinner" | "Breakfast";
  item: string;
}

export interface ActionAudit {
  name: string;
  email: string;
  at: string;
}

export interface PatrolIngredientAssignment {
  id: string;
  ingredient: string;
  scoutId: string;
  purchased?: boolean;
  purchasedBy?: ActionAudit | null;
}

export interface PatrolScoutPurchaseInfo {
  hasPriceEntered?: boolean;
  amountSpent?: number | null;
  paymentDetails?: string;
  updatedBy?: ActionAudit | null;
}

export interface PatrolPaymentSettlement {
  payerScoutId: string;
  payeeScoutId: string;
  paid?: boolean;
  paidBy?: ActionAudit | null;
  confirmed?: boolean;
  confirmedBy?: ActionAudit | null;
}

export interface PatrolGearItem {
  id: string;
  itemId: string;
  itemName: string;
  quantity: number;
}

export interface PatrolGearAssignment {
  id: string;
  gearItemId: string;
  gearName: string;
  quantity: number;
  scoutId: string;
  packed?: boolean;
  packedBy?: ActionAudit | null;
}

export interface PatrolGroup {
  id: string;
  name: string;
  patrolLeaderId: string | null;
  assistantPatrolLeaderId: string | null;
  memberIds: string[];
  menuItems?: PatrolMenuItem[];
  gearItems?: PatrolGearItem[];
  gearAssignments?: PatrolGearAssignment[];
  foodAssignments?: PatrolFoodAssignment[];
  ingredientAssignments?: PatrolIngredientAssignment[];
  scoutPurchases?: Record<string, PatrolScoutPurchaseInfo>;
  paymentSettlements?: PatrolPaymentSettlement[];
}

export interface EventLeaderAccess {
  id: string;
  name: string;
  roleLabel: string;
  encryptedPassword: string;
  createdAt: string;
}

export interface ChecklistSection {
  category: string;
  items: string[];
}

export const CAMPING_CHECKLIST_SECTIONS: ChecklistSection[] = [
  {
    category: "Personal Gear",
    items: [
      "Backpacking Backpack",
      "Sleeping bag (weather-appropriate)",
      "Sleeping pad (for comfort & warmth)",
      "Pillow (small camping pillow or stuff sack with clothes)",
      "Refillable water bottle",
      "Small daypack for a backpack that doesn't weigh 5 tons",
      "Flashlight or headlamp (you may need extra batteries)",
      "Personal medications (if needed)",
      "Sunscreen",
      "Scoutbook (Bring this to every campout)",
      "Anything you need if you are doing merit badges",
    ],
  },
  {
    category: "Clothing",
    items: [
      "Class B Scout uniform",
      "Class A Scout uniform",
      "Underwear (extra pair just in case)",
      "Socks (extra pair!)",
      "Sleeping Clothes",
      "Jacket or hoodie",
      "Hat",
      "Umbrella",
      "Sturdy closed-toe shoes (hiking shoes recommended)",
      "Camp shoes (any sort of comfy slippers)",
      "Clothes appropriate for the weather",
    ],
  },
  {
    category: "Toiletries",
    items: [
      "Toothbrush & toothpaste",
      "Sunscreen (toiletry bag)",
      "Bug spray (optional)",
      "Hand sanitizer",
      "1st aid kit",
    ],
  },
  {
    category: "Eating Gear",
    items: [
      "Mess kit (plate/bowl/cup)",
      "Utensils (fork, spoon, knife)",
      "Plate / bowl / cup",
    ],
  },
  {
    category: "Optional but Helpful",
    items: [
      "Pocketknife (If you have Totin Chit)",
      "Watch (Time is more useful than you think)",
      "Extra plastic bag (for dirty clothes)",
      "Book or quiet activity (cards/board games are really good)",
      "Fan (actually VERY helpful)",
      "Hammock",
      "Some shade",
      "Chair",
    ],
  },
  {
    category: "Forms",
    items: ["Medical Forms A, B", "Medical Form C"],
  },
];

export const CHECKLIST_ITEM_LINKS: Record<
  string,
  { url: string; label: string; details: string }
> = {
  "Medical Forms A, B": {
    url: "https://filestore.scouting.org/filestore/HealthSafety/pdf/680-001_AB.pdf",
    label: "Download",
    details:
      "BSA Annual Health and Medical Record (Parts A & B) — required for all Scouting events and campouts.",
  },
  "Medical Form C": {
    url: "https://scoutingevent.com/Download/251114289/OR/BSA_Medical_Form_Part_C.pdf",
    label: "Download",
    details:
      "Part C is mandatory for any resident/summer camp or any Scouting event lasting more than 72 consecutive hours. Must be completed by certified and licensed physicians (MD, DO), nurse practitioners, or physician assistants.",
  },
};

export interface OutingMeta {
  plainNotes: string;
  splUserIds: string[];
  splEmails?: string[];
  rsvpForm: RsvpFormConfig;
  details: OutingDetails;
  archived?: boolean;
  patrols?: PatrolGroup[];
  patrolsPublished?: boolean;
  eventLeaders?: EventLeaderAccess[];
  selectedChecklistItems?: string[];
}

const LEADER_WORDS = [
  "camp",
  "tent",
  "trail",
  "hike",
  "pine",
  "peak",
  "scout",
  "badge",
  "ridge",
  "river",
  "forest",
  "summit",
  "canyon",
  "timber",
  "meadow",
  "compass",
  "lantern",
  "boulder",
];

/**
 * Generates a 6-10 character password ending with 2 numeric digits (e.g. "trail42").
 */
export function generateEventLeaderPassword(): string {
  const word = LEADER_WORDS[Math.floor(Math.random() * LEADER_WORDS.length)];
  const digits = String(Math.floor(10 + Math.random() * 90)); // 10..99
  return `${word}${digits}`;
}

export const DEFAULT_RSVP_FIELDS: RsvpField[] = [
  {
    id: "scout_name",
    label: "Scout Name",
    type: "text",
    required: true,
    placeholder: "First name Last name",
  },
  {
    id: "scout_email",
    label: "Email",
    type: "email",
    required: true,
    placeholder: "scout@example.com",
  },
  {
    id: "dietary_restrictions",
    label: "Does the scout have any dietary restrictions?",
    type: "text",
    required: false,
    placeholder: "Enter dietary restriction details (e.g. Vegetarian, Peanut allergy)",
  },
  {
    id: "sec_transportation",
    label: "Adult Participation & Transportation",
    type: "section",
    required: false,
    helperText:
      "'Drive to' will involve drive to Campsite\n'Drive from' will involve drive from Campsite to Warm Springs Elementary School",
  },
  {
    id: "parents_email",
    label: "Parents Email",
    type: "email",
    required: true,
    placeholder: "parent@example.com",
  },
  {
    id: "adult_name",
    label: "Adult Name",
    type: "text",
    required: false,
    placeholder: "First name Last name",
  },
  {
    id: "adult_phone",
    label: "Adult Phone number",
    type: "tel",
    required: true,
    placeholder: "5551234567",
  },
  {
    id: "attending_driving_choice",
    label: "My scout is attending and I will",
    type: "select",
    required: true,
    options: [
      "Drive and attend",
      "Drive to and from, but cannot attend",
      "Drive to, but cannot attend",
      "Drive from, but cannot attend",
      "Cannot drive, but will attend",
      "Cannot drive or attend",
    ],
  },
  {
    id: "seat_belts",
    label: "Number of seat belts not including the driver in your vehicle",
    type: "number",
    required: true,
    placeholder: "e.g. 4",
  },
  {
    id: "vehicle_make_model_year",
    label: "Make / model / year of vehicle",
    type: "text",
    required: true,
    placeholder: "e.g. Toyota Sienna 2022",
  },
  {
    id: "sec_emergency",
    label: "Emergency Contact Information",
    type: "section",
    required: false,
  },
  {
    id: "emergency_contact_name",
    label: "Emergency Contact Name",
    type: "text",
    required: true,
    placeholder: "Full name",
  },
  {
    id: "emergency_contact_number",
    label: "Emergency Contact Number",
    type: "tel",
    required: true,
    placeholder: "(555) 123-4567",
  },
  {
    id: "medical_record_number",
    label: "Medical Record Number",
    type: "text",
    required: true,
    placeholder: "Medical record / BSA health form #",
  },
  {
    id: "medical_insurance_company",
    label: "Medical Insurance Company",
    type: "text",
    required: true,
    placeholder: "e.g. Kaiser / Blue Cross",
  },
  {
    id: "alternate_pickup",
    label:
      "If I cannot pick up my scout, I give permission to (please provide name and number)",
    type: "text",
    required: true,
    placeholder: "Name & phone number",
  },
  {
    id: "sec_leadership",
    label: "Leadership Role",
    type: "section",
    required: false,
  },
  {
    id: "leadership_role",
    label:
      "Do you want to lead the event as a Patrol Leader, Senior Patrol Leader, or Assistant Senior Patrol Leader?",
    type: "select",
    required: true,
    options: [
      "Patrol Leader",
      "Senior Patrol Leader",
      "Assistant Senior Patrol Leader",
      "None at all",
    ],
  },
  {
    id: "scout_rank",
    label: "Scout Rank",
    type: "select",
    required: false,
    options: [
      "No rank",
      "Scout",
      "Tenderfoot",
      "Second Class",
      "First Class",
      "Star",
      "Life",
      "Eagle",
    ],
  },
  {
    id: "sec_permission",
    label: "Parent Permission",
    type: "section",
    required: false,
    helperText:
      "By entering your name below, you as parent of scout named in this form, give permission for scout to attend this event. In accordance with applicable California law you consent to have the scout treated by licensed medical personnel for any injuries or illness that may arise and that requires immediate medical attention. If you are driving, you will ensure that all occupants are in seats with safety belts and will comply with B.S.A. rules and procedures pertaining to vehicle safety.",
  },
  {
    id: "parent_signature_name",
    label: "Parent Name",
    type: "text",
    required: true,
    placeholder: "Type parent full name",
  },
];

export interface RsvpTemplatePack {
  id: string;
  title: string;
  description: string;
  fields: Omit<RsvpField, "id">[];
}

export const RSVP_TEMPLATE_PACKS: RsvpTemplatePack[] = [
  {
    id: "driving_carpool",
    title: "Driving & Carpool Info",
    description: "Adult driver, phone, attendance/driving options, seat belts, vehicle",
    fields: [
      {
        label: "Driving & Carpool Information",
        type: "section",
        required: false,
        helperText:
          "'Drive to' will involve drive to Campsite. 'Drive from' will involve drive from Campsite to Warm Springs Elementary School.",
      },
      {
        label: "Adult Name",
        type: "text",
        required: false,
        placeholder: "First name Last name",
      },
      {
        label: "Adult Phone number",
        type: "tel",
        required: true,
        placeholder: "(555) 123-4567",
      },
      {
        label: "My scout is attending and I will",
        type: "select",
        required: true,
        options: [
          "Drive and attend",
          "Drive to and from, but cannot attend",
          "Drive to, but cannot attend",
          "Drive from, but cannot attend",
          "Cannot drive, but will attend",
          "Cannot drive or attend",
        ],
      },
      {
        label: "Number of seat belts not including the driver in your vehicle",
        type: "number",
        required: true,
        placeholder: "e.g. 4",
      },
      {
        label: "Make / model / year of vehicle",
        type: "text",
        required: true,
        placeholder: "e.g. Toyota Sienna 2022",
      },
    ],
  },
  {
    id: "emergency_medical",
    title: "Emergency Contact & Medical",
    description: "Emergency contact, medical record #, insurance, pickup permission",
    fields: [
      {
        label: "Emergency Contact Information",
        type: "section",
        required: false,
      },
      {
        label: "Emergency Contact Name",
        type: "text",
        required: true,
        placeholder: "Full name",
      },
      {
        label: "Emergency Contact Number",
        type: "tel",
        required: true,
        placeholder: "(555) 123-4567",
      },
      {
        label: "Medical Record Number",
        type: "text",
        required: true,
        placeholder: "Medical record / BSA health form #",
      },
      {
        label: "Medical Insurance Company",
        type: "text",
        required: true,
        placeholder: "e.g. Kaiser / Blue Cross",
      },
      {
        label:
          "If I cannot pick up my scout, I give permission to (please provide name and number)",
        type: "text",
        required: true,
        placeholder: "Name & phone number",
      },
    ],
  },
  {
    id: "leadership_role",
    title: "Leadership Role (PL / SPL)",
    description: "Ask if Scout wants to lead as Patrol Leader, SPL, or ASPL",
    fields: [
      {
        label: "Leadership Role",
        type: "section",
        required: false,
      },
      {
        label:
          "Do you want to lead the event as a Patrol Leader, Senior Patrol Leader, or Assistant Senior Patrol Leader?",
        type: "select",
        required: true,
        options: [
          "Patrol Leader",
          "Senior Patrol Leader",
          "Assistant Senior Patrol Leader",
          "None at all",
        ],
      },
    ],
  },
  {
    id: "parent_permission",
    title: "Parent Permission & Consent",
    description: "California medical consent, BSA vehicle safety & Parent Name",
    fields: [
      {
        label: "Parent Permission",
        type: "section",
        required: false,
        helperText:
          "By entering your name below, you as parent of scout named in this form, give permission for scout to attend this event. In accordance with applicable California law you consent to have the scout treated by licensed medical personnel for any injuries or illness that may arise and that requires immediate medical attention. If you are driving, you will ensure that all occupants are in seats with safety belts and will comply with B.S.A. rules and procedures pertaining to vehicle safety.",
      },
      {
        label: "Parent Name",
        type: "text",
        required: true,
        placeholder: "Type parent full name as signature",
      },
    ],
  },
];

const META_MARKER = "\n<!--TROOPHUB_META:";
const META_END = "-->";

export function parseOutingMeta(rawNotes?: string | null): OutingMeta {
  const defaultMeta: OutingMeta = {
    plainNotes: rawNotes ?? "",
    splUserIds: [],
    rsvpForm: {
      enabled: false,
      title: "Outing RSVP",
      instructions: "Please complete this RSVP form if you plan to attend.",
      fields: DEFAULT_RSVP_FIELDS,
    },
    details: {
      scoutLeader: "TBD",
      adultLeader: "TBD",
      eventLabel: "",
      permissionSlipDeadline: "",
      summary: "",
    },
  };

  if (!rawNotes) return defaultMeta;
  const idx = rawNotes.indexOf(META_MARKER);
  if (idx === -1) return defaultMeta;

  const plainNotes = rawNotes.slice(0, idx).trim();
  const after = rawNotes.slice(idx + META_MARKER.length);
  const endIdx = after.indexOf(META_END);
  const jsonStr = endIdx >= 0 ? after.slice(0, endIdx) : after;

  try {
    const parsed = JSON.parse(jsonStr) as Partial<OutingMeta>;
    const rawFields =
      parsed.rsvpForm &&
      Array.isArray(parsed.rsvpForm.fields) &&
      parsed.rsvpForm.fields.length > 0 &&
      (parsed.rsvpForm.fields.length > 4 ||
        parsed.rsvpForm.fields.some((f) => f.type === "section"))
        ? parsed.rsvpForm.fields.filter(
            (f) => f.id !== "patrol" && f.id !== "gear_notes"
          )
        : DEFAULT_RSVP_FIELDS;

    // Ensure Scout Rank dropdown exists right after the leadership question (same page)
    const RANK_OPTIONS = [
      "No rank",
      "Scout",
      "Tenderfoot",
      "Second Class",
      "First Class",
      "Star",
      "Life",
      "Eagle",
    ];
    let normalizedFields = rawFields.map((f) => {
      if (f.id === "scout_rank" || f.label.toLowerCase() === "scout rank") {
        return { ...f, options: RANK_OPTIONS };
      }
      if (f.id === "sec_transportation" || f.label.trim().toLowerCase() === "transportation") {
        return { ...f, label: "Adult Participation & Transportation" };
      }
      return f;
    });
    // Ensure Scout Name comes before Scout Email in Scout & Contact Info
    const sNameIdx = normalizedFields.findIndex(
      (f) => f.id === "scout_name" || f.label.trim().toLowerCase() === "scout name"
    );
    const sEmailIdx = normalizedFields.findIndex(
      (f) => f.id === "scout_email" || f.label.trim().toLowerCase() === "email"
    );
    if (sNameIdx >= 0 && sEmailIdx >= 0 && sEmailIdx < sNameIdx) {
      const [sNameField] = normalizedFields.splice(sNameIdx, 1);
      normalizedFields.splice(sEmailIdx, 0, sNameField);
    }
    // Ensure parents_email sits inside the Adult Participation & Transportation section
    const parentEmailIdx = normalizedFields.findIndex(
      (f) => f.id === "parents_email" || f.label.trim().toLowerCase() === "parents email"
    );
    const transIdx = normalizedFields.findIndex(
      (f) =>
        f.id === "sec_transportation" ||
        f.label.trim().toLowerCase() === "adult participation & transportation"
    );
    if (parentEmailIdx >= 0 && transIdx >= 0 && parentEmailIdx < transIdx) {
      const [parentEmailField] = normalizedFields.splice(parentEmailIdx, 1);
      const newTransIdx = normalizedFields.findIndex(
        (f) =>
          f.id === "sec_transportation" ||
          f.label.trim().toLowerCase() === "adult participation & transportation"
      );
      normalizedFields.splice(newTransIdx + 1, 0, parentEmailField);
    }
    const hasRankField = normalizedFields.some(
      (f) => f.id === "scout_rank" || f.label.toLowerCase() === "scout rank"
    );
    if (!hasRankField) {
      const leadIdx = normalizedFields.findIndex(
        (f) =>
          f.id === "leadership_role" ||
          f.label.toLowerCase().includes("patrol leader") ||
          f.label.toLowerCase().includes("lead the event")
      );
      if (leadIdx >= 0) {
        normalizedFields = [
          ...normalizedFields.slice(0, leadIdx + 1),
          {
            id: "scout_rank",
            label: "Scout Rank",
            type: "select",
            required: false,
            options: RANK_OPTIONS,
          },
          ...normalizedFields.slice(leadIdx + 1),
        ];
      }
    }

    return {
      plainNotes,
      splUserIds: Array.isArray(parsed.splUserIds) ? parsed.splUserIds : [],
      splEmails: Array.isArray(parsed.splEmails) ? parsed.splEmails : [],
      rsvpForm: parsed.rsvpForm
        ? {
            enabled: Boolean(parsed.rsvpForm.enabled),
            title: parsed.rsvpForm.title || "Outing RSVP",
            instructions: parsed.rsvpForm.instructions || "",
            fields: normalizedFields,
          }
        : defaultMeta.rsvpForm,
      details: {
        scoutLeader: parsed.details?.scoutLeader ?? "TBD",
        adultLeader: parsed.details?.adultLeader ?? "TBD",
        eventLabel: parsed.details?.eventLabel ?? "",
        permissionSlipDeadline: parsed.details?.permissionSlipDeadline ?? "",
        summary: parsed.details?.summary ?? "",
        locationAddress: parsed.details?.locationAddress ?? "",
        googleMapsUrl: parsed.details?.googleMapsUrl ?? "",
      },
      archived: Boolean(parsed.archived),
      patrols: Array.isArray(parsed.patrols) ? parsed.patrols : [],
      patrolsPublished: Boolean(parsed.patrolsPublished),
      eventLeaders: Array.isArray(parsed.eventLeaders) ? parsed.eventLeaders : [],
      selectedChecklistItems: Array.isArray(parsed.selectedChecklistItems)
        ? parsed.selectedChecklistItems
        : [],
    };
  } catch {
    return defaultMeta;
  }
}

export function serializeOutingMeta(meta: OutingMeta): string {
  const payload = JSON.stringify({
    splUserIds: meta.splUserIds,
    splEmails: meta.splEmails ?? [],
    rsvpForm: meta.rsvpForm,
    details: meta.details,
    archived: Boolean(meta.archived),
    patrols: meta.patrols ?? [],
    patrolsPublished: Boolean(meta.patrolsPublished),
    eventLeaders: meta.eventLeaders ?? [],
    selectedChecklistItems: meta.selectedChecklistItems ?? [],
  });
  return `${(meta.plainNotes || "").trim()}${META_MARKER}${payload}${META_END}`;
}

export function parseScoutLeaderNames(scoutLeader?: string | null): string[] {
  if (!scoutLeader) return [];
  return scoutLeader
    .split(",")
    .map((s) => s.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase())
    .filter((s) => s.length > 0 && s !== "tbd");
}

export function parseScoutLeaderEmails(scoutLeader?: string | null): string[] {
  if (!scoutLeader) return [];
  const emails: string[] = [];
  for (const part of scoutLeader.split(",")) {
    const match = part.match(/\(([^)@\s]+@[^)\s]+)\)/);
    if (match?.[1]) {
      emails.push(match[1].trim().toLowerCase());
    }
  }
  return emails;
}

export function isUserOutingSpl(
  meta: OutingMeta,
  user: {
    id?: string | null;
    email?: string | null;
    full_name?: string | null;
    view_as_role?: string | null;
  }
): boolean {
  if (user.view_as_role && user.view_as_role !== "scout_leader") {
    return false;
  }
  const idMatch = Boolean(user.id && meta.splUserIds.includes(user.id));
  const normEmail = (user.email ?? "").trim().toLowerCase();
  const emailMatch = Boolean(
    normEmail &&
      ((meta.splEmails ?? []).some((e) => e.trim().toLowerCase() === normEmail) ||
        parseScoutLeaderEmails(meta.details?.scoutLeader).includes(normEmail))
  );
  const normName = (user.full_name ?? "").trim().toLowerCase();
  const nameMatch = Boolean(
    normName && parseScoutLeaderNames(meta.details?.scoutLeader).includes(normName)
  );
  return idMatch || emailMatch || nameMatch;
}
