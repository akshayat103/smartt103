import { indexKnowledgeDocument } from "./rag";

function stripHtml(html: string): string {
  const withoutBlocks = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ");

  const withBreaks = withoutBlocks
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n");

  return withBreaks
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function fetchScoutingPage(
  url: string
): Promise<{ title: string; url: string; content: string } | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "TroopHub-Assistant/1.0 (+https://www.scouting.org)",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch
      ? stripHtml(titleMatch[1]).replace(/\s*\|\s*Boy Scouts of America.*$/i, "")
      : url;

    // Prefer <main> or <article> when available
    const mainMatch =
      html.match(/<main[\s\S]*?<\/main>/i) ||
      html.match(/<article[\s\S]*?<\/article>/i);
    const content = stripHtml(mainMatch ? mainMatch[0] : html);
    if (!content || content.length < 100) return null;

    return {
      title: title || "Scouting.org",
      url,
      content: content.slice(0, 12000),
    };
  } catch {
    return null;
  }
}

export function isScoutingProgramQuestion(question: string): boolean {
  const q = question.toLowerCase();
  return /\b(merit badge|rank|requirements?|eagle|life|star|first class|second class|tenderfoot|scout rank|award|awards|advancement|scouting\.org|bsa|scouts bsa|cub scout|palm|board of review|scoutmaster conference)\b/.test(
    q
  );
}

const MERIT_BADGE_SLUG_HINTS: Array<[RegExp, string]> = [
  [/\bfirst aid\b/i, "first-aid"],
  [/\bcamping\b/i, "camping"],
  [/\bcooking\b/i, "cooking"],
  [/\bbackpacking\b/i, "backpacking"],
  [/\bhiking\b/i, "hiking"],
  [/\bswimming\b/i, "swimming"],
  [/\blifesaving\b/i, "lifesaving"],
  [/\bemergency preparedness\b/i, "emergency-preparedness"],
  [/\benvironmental science\b/i, "environmental-science"],
  [/\bsustainability\b/i, "sustainability"],
  [/\bpersonal fitness\b/i, "personal-fitness"],
  [/\bpersonal management\b/i, "personal-management"],
  [/\bfamily life\b/i, "family-life"],
  [/\bcommunication\b/i, "communication"],
  [/\bcycling\b/i, "cycling"],
  [/\bwilderness survival\b/i, "wilderness-survival"],
  [/\bcitizenship in the community\b/i, "citizenship-in-the-community"],
  [/\bcitizenship in the nation\b/i, "citizenship-in-the-nation"],
  [/\bcitizenship in the world\b/i, "citizenship-in-the-world"],
  [/\bcitizenship in society\b/i, "citizenship-in-society"],
  [/\bpioneering\b/i, "pioneering"],
  [/\borienteering\b/i, "orienteering"],
  [/\bgeocaching\b/i, "geocaching"],
  [/\bkayaking\b/i, "kayaking"],
  [/\bcanoeing\b/i, "canoeing"],
  [/\barchery\b/i, "archery"],
  [/\brifle shooting\b/i, "rifle-shooting"],
  [/\bshotgun shooting\b/i, "shotgun-shooting"],
  [/\bfish and wildlife\b/i, "fish-and-wildlife-management"],
  [/\bweather\b/i, "weather"],
  [/\bastronomy\b/i, "astronomy"],
  [/\brobotics\b/i, "robotics"],
  [/\bprogramming\b/i, "programming"],
  [/\bcybersecurity\b/i, "digital-technology"],
];

export async function fetchScoutingOrgContext(
  question: string
): Promise<Array<{ title: string; url: string; content: string }>> {
  const candidateUrls: string[] = [];
  const q = question.toLowerCase();

  // 1. Specific Merit Badge page
  for (const [pattern, slug] of MERIT_BADGE_SLUG_HINTS) {
    if (pattern.test(q)) {
      candidateUrls.push(`https://www.scouting.org/merit-badges/${slug}/`);
    }
  }

  // Generic "<name> merit badge" slug guess
  const mbMatch = q.match(/([a-z0-9\s-]{3,35})\s+merit\s+badge/i);
  if (mbMatch) {
    const slug = mbMatch[1]
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (slug && !candidateUrls.includes(`https://www.scouting.org/merit-badges/${slug}/`)) {
      candidateUrls.push(`https://www.scouting.org/merit-badges/${slug}/`);
    }
  }

  // 2. Rank requirements / Advancement pages
  if (
    /\b(rank|tenderfoot|second class|first class|star|life|eagle|advancement|scout rank)\b/.test(
      q
    )
  ) {
    candidateUrls.push(
      "https://www.scouting.org/programs/scouts-bsa/advancement-and-awards/rank-requirements/",
      "https://www.scouting.org/programs/scouts-bsa/advancement-and-awards/"
    );
  }

  // 3. Awards pages
  if (/\b(award|awards|religious emblem|heroism|hornaday|outdoor ethics)\b/.test(q)) {
    candidateUrls.push("https://www.scouting.org/awards/awards-central/");
  }

  const fetched = (
    await Promise.all(candidateUrls.slice(0, 3).map((u) => fetchScoutingPage(u)))
  ).filter((x): x is { title: string; url: string; content: string } => Boolean(x));

  // 4. Fallback: scouting.org site search
  if (fetched.length === 0) {
    try {
      const searchUrl = `https://www.scouting.org/?s=${encodeURIComponent(question)}`;
      const res = await fetch(searchUrl, {
        headers: {
          "User-Agent": "TroopHub-Assistant/1.0 (+https://www.scouting.org)",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const html = await res.text();
        const links = Array.from(
          html.matchAll(
            /href="(https:\/\/www\.scouting\.org\/(?!wp-|feed|tag|category)[^"#?]+\/)"/gi
          )
        )
          .map((m) => m[1])
          .filter((u, idx, arr) => u !== "https://www.scouting.org/" && arr.indexOf(u) === idx)
          .slice(0, 2);

        const searchPages = (
          await Promise.all(links.map((u) => fetchScoutingPage(u)))
        ).filter((x): x is { title: string; url: string; content: string } => Boolean(x));
        fetched.push(...searchPages);
      }
    } catch {
      // Ignore search network errors
    }
  }

  return fetched;
}

const CORE_SCOUTING_ORG_URLS = [
  {
    externalId: "scouting-org:merit-badges-all",
    title: "Scouting.org — All Merit Badges",
    url: "https://www.scouting.org/skills/merit-badges/all/",
  },
  {
    externalId: "scouting-org:rank-requirements",
    title: "Scouting.org — Scouts BSA Rank Requirements",
    url: "https://www.scouting.org/programs/scouts-bsa/advancement-and-awards/rank-requirements/",
  },
  {
    externalId: "scouting-org:advancement-awards",
    title: "Scouting.org — Scouts BSA Advancement & Awards",
    url: "https://www.scouting.org/programs/scouts-bsa/advancement-and-awards/",
  },
  {
    externalId: "scouting-org:awards-central",
    title: "Scouting.org — Awards Central",
    url: "https://www.scouting.org/awards/awards-central/",
  },
];

export async function syncScoutingOrgKnowledge(): Promise<number> {
  let indexed = 0;
  for (const src of CORE_SCOUTING_ORG_URLS) {
    const page = await fetchScoutingPage(src.url);
    if (!page) continue;
    const res = await indexKnowledgeDocument({
      sourceType: "manual",
      externalId: src.externalId,
      title: src.title,
      url: src.url,
      content: page.content,
    });
    if (!res.skipped) indexed++;
  }
  return indexed;
}
