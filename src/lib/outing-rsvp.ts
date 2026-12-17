export interface RsvpField {
  id: string;
  label: string;
  type: "text" | "textarea" | "select";
  required: boolean;
  options?: string[];
  placeholder?: string;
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
}

export interface OutingMeta {
  plainNotes: string;
  splUserIds: string[];
  rsvpForm: RsvpFormConfig;
  details: OutingDetails;
}

export const DEFAULT_RSVP_FIELDS: RsvpField[] = [
  {
    id: "patrol",
    label: "Patrol Name",
    type: "text",
    required: false,
    placeholder: "e.g. Eagle Patrol",
  },
  {
    id: "parent_contact",
    label: "Parent / Guardian Name & Phone",
    type: "text",
    required: true,
    placeholder: "e.g. Jane Doe (555-123-4567)",
  },
  {
    id: "transportation",
    label: "Transportation / Carpool",
    type: "select",
    required: true,
    options: [
      "Parent dropping off & picking up",
      "Needs a ride",
      "Can drive (specify seatbelts in notes)",
    ],
  },
  {
    id: "dietary_medical",
    label: "Dietary Restrictions / Allergies / Medical Notes",
    type: "textarea",
    required: false,
    placeholder: "Vegetarian, nut allergy, inhaler, etc. (or None)",
  },
  {
    id: "gear_notes",
    label: "Tent / Gear Needs",
    type: "text",
    required: false,
    placeholder: "e.g. Need troop tent / bringing own tent",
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
    return {
      plainNotes,
      splUserIds: Array.isArray(parsed.splUserIds) ? parsed.splUserIds : [],
      rsvpForm: parsed.rsvpForm
        ? {
            enabled: Boolean(parsed.rsvpForm.enabled),
            title: parsed.rsvpForm.title || "Outing RSVP",
            instructions: parsed.rsvpForm.instructions || "",
            fields:
              Array.isArray(parsed.rsvpForm.fields) &&
              parsed.rsvpForm.fields.length > 0
                ? parsed.rsvpForm.fields
                : DEFAULT_RSVP_FIELDS,
          }
        : defaultMeta.rsvpForm,
      details: {
        scoutLeader: parsed.details?.scoutLeader ?? "TBD",
        adultLeader: parsed.details?.adultLeader ?? "TBD",
        eventLabel: parsed.details?.eventLabel ?? "",
        permissionSlipDeadline: parsed.details?.permissionSlipDeadline ?? "",
        summary: parsed.details?.summary ?? "",
      },
    };
  } catch {
    return defaultMeta;
  }
}

export function serializeOutingMeta(meta: OutingMeta): string {
  const payload = JSON.stringify({
    splUserIds: meta.splUserIds,
    rsvpForm: meta.rsvpForm,
    details: meta.details,
  });
  return `${(meta.plainNotes || "").trim()}${META_MARKER}${payload}${META_END}`;
}
