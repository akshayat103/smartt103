import OpenAI from "openai";
import { createAdminClient } from "./supabase/admin";
import { sha256Hash } from "./crypto";
import {
  fetchScoutingOrgContext,
  isScoutingProgramQuestion,
  syncScoutingOrgKnowledge,
} from "./scouting-org";
import type { Citation, RoleName } from "./types";

function getOpenAIClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }
  return new OpenAI({ apiKey });
}

export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function chunkText(
  rawText: string,
  maxChars = 1400,
  overlap = 200
): string[] {
  const text = cleanText(rawText);
  if (!text) return [];
  if (text.length <= maxChars) return [text];

  const chunks: string[] = [];
  let start = 0;

  while (start < text.length) {
    let end = Math.min(start + maxChars, text.length);

    if (end < text.length) {
      const lastBreak = Math.max(
        text.lastIndexOf("\n\n", end),
        text.lastIndexOf(". ", end)
      );
      if (lastBreak > start + maxChars * 0.5) {
        end = lastBreak + 1;
      }
    }

    const slice = text.slice(start, end).trim();
    if (slice) chunks.push(slice);

    if (end >= text.length) break;
    start = Math.max(0, end - overlap);
  }

  return chunks;
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const openai = getOpenAIClient();
  const model = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
  const res = await openai.embeddings.create({
    model,
    input: text.slice(0, 8000),
  });
  return res.data[0].embedding;
}

export async function generateEmbeddingsBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const openai = getOpenAIClient();
  const model = process.env.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small";
  const allEmbeddings: number[][] = [];

  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50).map((t) => t.slice(0, 8000));
    const res = await openai.embeddings.create({
      model,
      input: batch,
    });
    for (const item of res.data) {
      allEmbeddings.push(item.embedding);
    }
  }
  return allEmbeddings;
}

export async function indexKnowledgeDocument(params: {
  sourceType: "google_drive" | "inventory" | "outing" | "wishlist" | "borrowing" | "manual";
  externalId: string;
  driveSourceId?: string | null;
  title: string;
  url?: string | null;
  mimeType?: string | null;
  content: string;
  allowedRoles?: RoleName[];
  metadata?: Record<string, unknown>;
}): Promise<{ skipped: boolean; chunkCount: number }> {
  const admin = createAdminClient();
  const cleaned = cleanText(params.content);
  if (!cleaned) {
    return { skipped: true, chunkCount: 0 };
  }

  const contentHash = sha256Hash(cleaned);
  const allowedRoles: RoleName[] = params.allowedRoles ?? [
    "super_admin",
    "troop_admin",
    "scoutmaster",
    "quartermaster",
    "committee_member",
    "parent",
    "scout",
  ];

  const { data: existing } = await admin
    .from("knowledge_documents")
    .select("id, content_hash")
    .eq("source_type", params.sourceType)
    .eq("external_id", params.externalId)
    .maybeSingle();

  if (existing && existing.content_hash === contentHash) {
    const { count } = await admin
      .from("knowledge_chunks")
      .select("id", { count: "exact", head: true })
      .eq("document_id", existing.id);
    if ((count ?? 0) > 0) {
      return { skipped: true, chunkCount: count ?? 0 };
    }
  }

  const { data: doc, error: docError } = await admin
    .from("knowledge_documents")
    .upsert(
      {
        source_type: params.sourceType,
        external_id: params.externalId,
        drive_source_id: params.driveSourceId ?? null,
        title: params.title,
        url: params.url ?? null,
        mime_type: params.mimeType ?? "text/plain",
        content_hash: contentHash,
        raw_content: cleaned,
        allowed_roles: allowedRoles,
        metadata: params.metadata ?? {},
        last_indexed_at: new Date().toISOString(),
      },
      { onConflict: "source_type,external_id" }
    )
    .select("id")
    .single();

  if (docError || !doc) {
    throw new Error(`Failed to upsert knowledge document: ${docError?.message}`);
  }

  await admin.from("knowledge_chunks").delete().eq("document_id", doc.id);

  const chunks = chunkText(cleaned);
  const embeddings = await generateEmbeddingsBatch(chunks);

  for (let i = 0; i < chunks.length; i += 50) {
    const rows = chunks.slice(i, i + 50).map((chunk, offset) => ({
      document_id: doc.id,
      chunk_index: i + offset,
      content: chunk,
      token_count: Math.ceil(chunk.length / 4),
      embedding: embeddings[i + offset],
      allowed_roles: allowedRoles,
      metadata: {
        title: params.title,
        source_type: params.sourceType,
        chunk_index: i + offset,
      },
    }));
    const { error: chunkErr } = await admin.from("knowledge_chunks").insert(rows);
    if (chunkErr) {
      throw new Error(`Failed to insert chunk batch ${i}: ${chunkErr.message}`);
    }
  }

  return { skipped: false, chunkCount: chunks.length };
}

export async function syncStructuredTroopKnowledge(): Promise<{
  indexedDocs: number;
}> {
  const admin = createAdminClient();
  let indexedDocs = 0;

  // 1. Inventory summary
  const { data: items } = await admin
    .from("inventory_items")
    .select("id, name, brand, model, quantity_owned, available_quantity, condition, storage_location, owner_type, inventory_categories(name)");

  if (items && items.length > 0) {
    const lines = items.map((it) => {
      const cat = (it.inventory_categories as { name?: string } | null)?.name ?? "Uncategorized";
      return `- ${it.name} (${cat}): Owned=${it.quantity_owned}, Available=${it.available_quantity}, Condition=${it.condition}, Location=${it.storage_location ?? "N/A"}, Brand=${it.brand ?? ""} ${it.model ?? ""}`;
    });
    const res = await indexKnowledgeDocument({
      sourceType: "inventory",
      externalId: "troop-inventory-snapshot",
      title: "TroopHub Live Inventory Catalog",
      url: "/inventory",
      content: `Troop Inventory Summary:\n${lines.join("\n")}`,
    });
    if (!res.skipped) indexedDocs++;
  }

  // 2. Outings & Equipment Checklists
  const { data: outings } = await admin
    .from("outings")
    .select("id, name, outing_type, start_date, end_date, location, status, expected_attendance, outing_inventory(required_quantity, assigned_quantity, status, inventory_items(name))")
    .order("start_date", { ascending: false })
    .limit(20);

  if (outings && outings.length > 0) {
    const lines = outings.map((o) => {
      const gearList = (o.outing_inventory ?? []) as unknown as Array<{
        required_quantity: number;
        assigned_quantity: number;
        status: string;
        inventory_items: { name: string } | { name: string }[] | null;
      }>;
      const gear = gearList
        .map((g) => {
          const itemObj = Array.isArray(g.inventory_items)
            ? g.inventory_items[0]
            : g.inventory_items;
          return `${itemObj?.name ?? "Item"} (req ${g.required_quantity}, assigned ${g.assigned_quantity}, ${g.status})`;
        })
        .join("; ");
      return `Outing: ${o.name} (${o.outing_type}) | Dates: ${o.start_date} to ${o.end_date} | Location: ${o.location ?? "TBD"} | Status: ${o.status} | Attendance: ${o.expected_attendance} | Equipment: ${gear || "None assigned"}`;
    });
    const res = await indexKnowledgeDocument({
      sourceType: "outing",
      externalId: "troop-outings-snapshot",
      title: "TroopHub Outings & Equipment Checklists",
      url: "/outings",
      content: lines.join("\n"),
    });
    if (!res.skipped) indexedDocs++;
  }

  // 3. Wishlist
  const { data: wishlist } = await admin
    .from("wishlist_items")
    .select("item_name, quantity_needed, quantity_committed, quantity_purchased, estimated_price, priority, status");

  if (wishlist && wishlist.length > 0) {
    const lines = wishlist.map(
      (w) =>
        `- ${w.item_name}: Needed=${w.quantity_needed}, Committed=${w.quantity_committed}, Purchased=${w.quantity_purchased}, EstPrice=$${w.estimated_price ?? 0}, Priority=${w.priority}, Status=${w.status}`
    );
    const res = await indexKnowledgeDocument({
      sourceType: "wishlist",
      externalId: "troop-wishlist-snapshot",
      title: "TroopHub Equipment Wishlist",
      url: "/wishlist",
      content: `Troop Wishlist Items:\n${lines.join("\n")}`,
    });
    if (!res.skipped) indexedDocs++;
  }

  // 4. Borrowing records (restricted to leadership + committee for privacy of borrower names)
  const { data: borrows } = await admin
    .from("borrowing_records")
    .select("borrower_name, direction, quantity, checkout_date, expected_return_date, status, inventory_items(name)")
    .in("status", ["active", "overdue", "damaged", "lost"]);

  if (borrows && borrows.length > 0) {
    const lines = borrows.map((b) => {
      const itemName = (b.inventory_items as { name?: string } | null)?.name ?? "Equipment";
      return `- ${itemName} (qty ${b.quantity}) | Borrower: ${b.borrower_name} | Direction: ${b.direction} | Checkout: ${b.checkout_date} | Due: ${b.expected_return_date} | Status: ${b.status}`;
    });
    const res = await indexKnowledgeDocument({
      sourceType: "borrowing",
      externalId: "troop-borrowing-snapshot",
      title: "TroopHub Active & Overdue Borrowing Records",
      url: "/borrowing",
      allowedRoles: ["super_admin", "troop_admin", "scoutmaster", "quartermaster", "committee_member"],
      content: `Active & Overdue Equipment Borrowing:\n${lines.join("\n")}`,
    });
    if (!res.skipped) indexedDocs++;
  }

  // 5. Core Scouting.org reference pages (Merit Badges, Rank Requirements, Awards)
  try {
    indexedDocs += await syncScoutingOrgKnowledge();
  } catch {
    // Do not fail troop sync if scouting.org is temporarily unreachable
  }

  return { indexedDocs };
}

export async function answerTroopQuestion(params: {
  question: string;
  userRoles: RoleName[];
  history?: Array<{ role: "user" | "assistant"; content: string }>;
}): Promise<{ answer: string; citations: Citation[] }> {
  const admin = createAdminClient();
  const openai = getOpenAIClient();

  const { data: config } = await admin
    .from("chatbot_config")
    .select("*")
    .limit(1)
    .maybeSingle();

  const assistantName = config?.assistant_name ?? "TroopHub Assistant";
  const systemInstructions =
    config?.system_instructions ??
    "You are TroopHub Assistant. Answer accurately using only the provided troop context. Cite sources. If information is unavailable, clearly say so.";
  const answerStyle = config?.answer_style ?? "concise";

  const queryEmbedding = await generateEmbedding(params.question);

  const { data: matched, error: matchErr } = await admin.rpc(
    "match_knowledge_chunks",
    {
      query_embedding: queryEmbedding,
      match_count: 10,
      user_roles: params.userRoles,
    }
  );

  if (matchErr) {
    throw new Error(`Vector search failed: ${matchErr.message}`);
  }

  const chunks = (matched ?? []) as Array<{
    id: string;
    document_id: string;
    title: string;
    url: string | null;
    source_type: string;
    content: string;
    similarity: number;
  }>;

  let relevantChunks = chunks.filter((c) => c.similarity >= 0.15);

  // Always run keyword search in parallel for exact names/trips (e.g. "Mission Peak")
  const stopWords = new Set(["what", "when", "where", "which", "about", "tell", "does", "have", "with", "from", "this", "that", "there"]);
  const keywords = params.question
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w.toLowerCase()))
    .slice(0, 5);

  if (keywords.length > 0) {
    // 1. Try AND query first (chunks containing ALL keywords, e.g. "Mission" AND "peak")
    let andQuery = admin
      .from("knowledge_chunks")
      .select(
        "id, document_id, content, allowed_roles, knowledge_documents!inner(title, url, source_type)"
      )
      .overlaps("allowed_roles", params.userRoles);
    for (const kw of keywords.slice(0, 3)) {
      andQuery = andQuery.ilike("content", `%${kw}%`);
    }
    const { data: andRows } = await andQuery.limit(6);

    // 2. Fallback OR query if AND returned fewer than 3
    let kwRows = andRows ?? [];
    if (kwRows.length < 3) {
      const orFilter = keywords.map((k) => `content.ilike.%${k}%`).join(",");
      const { data: orRows } = await admin
        .from("knowledge_chunks")
        .select(
          "id, document_id, content, allowed_roles, knowledge_documents!inner(title, url, source_type)"
        )
        .overlaps("allowed_roles", params.userRoles)
        .or(orFilter)
        .limit(6);
      kwRows = [...kwRows, ...(orRows ?? [])];
    }

    const seenIds = new Set(relevantChunks.map((c) => c.id));
    const exactMatches: typeof relevantChunks = [];
    for (const row of kwRows) {
      if (seenIds.has(row.id)) continue;
      const doc = row.knowledge_documents as unknown as {
        title: string;
        url: string | null;
        source_type: string;
      };
      exactMatches.push({
        id: row.id,
        document_id: row.document_id,
        title: doc.title,
        url: doc.url,
        source_type: doc.source_type,
        content: row.content,
        similarity: 0.9,
      });
      seenIds.add(row.id);
    }
    relevantChunks = [...exactMatches, ...relevantChunks].slice(0, 10);
  }

  // Live Scouting.org lookup for merit badges, rank requirements, awards, or fallback
  if (isScoutingProgramQuestion(params.question) || relevantChunks.length === 0) {
    const scoutingPages = await fetchScoutingOrgContext(params.question);
    for (let i = 0; i < scoutingPages.length; i++) {
      const sp = scoutingPages[i];
      relevantChunks.push({
        id: `scouting-org-${i}`,
        document_id: `scouting-org:${sp.url}`,
        title: sp.title,
        url: sp.url,
        source_type: "scouting.org",
        content: sp.content.slice(0, 5000),
        similarity: 0.95,
      });
    }
  }

  if (relevantChunks.length === 0) {
    return {
      answer:
        "I could not find relevant information in the authorized TroopHub knowledge base or on scouting.org to answer that question. Please check if the relevant Google Drive documents are synced or if you have permission to view those records.",
      citations: [],
    };
  }

  const contextBlock = relevantChunks
    .map(
      (c, idx) =>
        `[Source ${idx + 1}: ${c.title} (${c.source_type})${c.url ? ` - ${c.url}` : ""}]\n${c.content}`
    )
    .join("\n\n---\n\n");

  const chatModel = process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini";
  const completion = await openai.chat.completions.create({
    model: chatModel,
    temperature: 0.2,
    messages: [
      {
        role: "system",
        content: `${systemInstructions}\nAssistant Name: ${assistantName}\nAnswer Style: ${answerStyle}\nRules:\n1. Only state facts supported by the Context below.\n2. Include source references like [Source 1] inline.\n3. If the context does not contain enough information, explicitly state what is missing and do not guess.`,
      },
      ...(params.history ?? []).slice(-6),
      {
        role: "user",
        content: `Context:\n${contextBlock}\n\nQuestion: ${params.question}`,
      },
    ],
  });

  const answer =
    completion.choices[0]?.message?.content ??
    "Unable to generate a response.";

  const seenDocs = new Set<string>();
  const citations: Citation[] = [];
  for (const c of relevantChunks) {
    if (!seenDocs.has(c.document_id)) {
      seenDocs.add(c.document_id);
      citations.push({
        document_id: c.document_id,
        title: c.title,
        url: c.url,
        source_type: c.source_type,
        similarity: Number(c.similarity.toFixed(3)),
      });
    }
  }

  return { answer, citations };
}
