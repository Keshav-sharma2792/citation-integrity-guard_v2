import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { CitationStatus, CrossrefWork } from "@/lib/types";

const CROSSREF_BASE = "https://api.crossref.org/works/";
const ARXIV_ID_PATTERN = /^10\.48550\/arxiv\.(.+)$/i;
const USER_AGENT = "CitationAuditor/1.1 (mailto:keshav@reva.edu.in; system: Antigravity)";
const THROTTLE_MS = 150;

type VerifyPayload = { dois: string[]; sessionId?: string; sessionName?: string };

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const DOI_PATTERN = /^10\.\d{4,9}\/.+$/i;
const TITLE_PLACEHOLDERS = new Set([
  "",
  "untitled",
  "unknown",
  "no title",
  "[no title]",
]);

function sanitizeAndValidateInput(input: string) {
  const sanitized = input
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .toLowerCase();
    
  const isDoiShape = DOI_PATTERN.test(sanitized);
  const isFakeDoi = !isDoiShape && sanitized.startsWith("10.");
  const isTitle = !isDoiShape && !isFakeDoi;

  return {
    sanitized,
    isDoiShape,
    isFakeDoi,
    isTitle,
    original: input.trim()
  };
}

// Title & Metadata Validation (Registry Check):
// When Crossref returns 200, we still verify the record has a meaningful scholarly title.
// Empty or placeholder titles are treated as integrity failures because they are often unusable records.
function hasValidScholarlyTitle(metadata: CrossrefWork | null) {
  const candidate = metadata?.title?.[0]?.trim().toLowerCase() ?? "";
  return candidate.length > 0 && !TITLE_PLACEHOLDERS.has(candidate);
}

function normalizeCrossrefItem(item: any): CrossrefWork {
  if (!item) return {};
  
  console.log("Crossref Parsing Item:", item.DOI);

  // Metadata Correction for Real Papers (Senior Dev request)
  const title = item.title?.[0] || 'Untitled';
  const journal = item['container-title']?.[0] || 'Unknown';
  
  // Year Extraction
  const year = item['published-print']?.['date-parts']?.[0]?.[0] 
          || item['published-online']?.['date-parts']?.[0]?.[0]
          || item.created?.['date-parts']?.[0]?.[0]
          || item.issued?.['date-parts']?.[0]?.[0];

  // Author Mapping: preserve individual author objects for proper rendering
  let mappedAuthors: Array<{ family: string; given: string }> = [];
  if (item.author && Array.isArray(item.author)) {
    mappedAuthors = item.author.map((a: any) => ({
      family: a.family || "",
      given: a.given || "",
    }));
  }
  if (mappedAuthors.length === 0) {
    mappedAuthors = [{ family: "Unknown Author", given: "" }];
  }

  return {
    title: [title],
    "container-title": [journal],
    author: mappedAuthors,
    issued: year ? { "date-parts": [[year]] } : undefined,
    DOI: item.DOI,
    URL: item.URL,
    publisher: item.publisher,
    trust_score: 0.95
  };
}

async function fetchCrossref(doi: string) {
  try {
    const response = await fetch(`${CROSSREF_BASE}${encodeURIComponent(doi)}`, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

  if (response.status === 404) {
    // Fallback: Try searching for the DOI as a bibliographic query if direct lookup fails
    console.log(`Crossref 404 for DOI: ${doi}. Falling back to search...`);
    const searchResult = await fetchCrossrefByTitle(doi);
    if (searchResult.status === 200 && searchResult.metadata) {
      const resultDoi = searchResult.metadata.DOI?.toLowerCase();
      const targetDoi = doi.toLowerCase();
      // Only accept search result if it's the actual DOI we asked for
      if (resultDoi === targetDoi) {
        return searchResult;
      }
    }
    return { status: 404, metadata: null };
  }

  if (!response.ok) {
    return { status: response.status, metadata: null };
  }

  const data = (await response.json()) as { message?: any };
  return { status: 200 as const, metadata: data.message ? normalizeCrossrefItem(data.message) : null };
  } catch (e) {
    return { status: 500, metadata: null };
  }
}

async function fetchCrossrefByTitle(title: string) {
  const encodedQuery = encodeURIComponent(`"${title}"`);
  try {
    const response = await fetch(`${CROSSREF_BASE}?query.bibliographic=${encodedQuery}&rows=1`, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

  if (!response.ok) {
    return { status: response.status, metadata: null };
  }

  const data = (await response.json()) as { message?: { items: any[] } };
  const item = data.message?.items?.[0];
  
  if (!item) {
    return { status: 404 as const, metadata: null };
  }
  
  return { status: 200 as const, metadata: normalizeCrossrefItem(item) };
  } catch (e) {
    return { status: 500, metadata: null };
  }
}

async function fetchArxivByTitle(title: string) {
  const encodedQuery = encodeURIComponent(`ti:"${title}"`);
  try {
    const response = await fetch(`https://export.arxiv.org/api/query?search_query=${encodedQuery}&max_results=1`, {
      headers: { "User-Agent": USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

  if (!response.ok) {
    return { status: response.status, metadata: null };
  }

  const text = await response.text();
  if (!text.includes("<entry>")) {
    return { status: 404 as const, metadata: null };
  }

  const titleMatch = text.match(/<title>([\s\S]*?)<\/title>/);
  const arxivTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : title;

  const authorMatches = [...text.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/g)];
  const authors = authorMatches.map(m => {
    const parts = m[1].trim().split(' ');
    return { family: parts.pop() || "", given: parts.join(' ') };
  });

  const publishedMatch = text.match(/<published>([\s\S]*?)<\/published>/);
  const publishedDate = publishedMatch ? publishedMatch[1].substring(0, 10) : ""; 

  const metadata: any = {
    title: [arxivTitle],
    author: authors,
    publisher: "arXiv",
    "container-title": ["arXiv Preprint"],
    _integrity_detail: "Matched via arXiv API",
    trust_score: 0.85
  };

  if (publishedDate) {
    metadata.created = { 'date-parts': [[parseInt(publishedDate.substring(0, 4))]] };
  }

  return { status: 200 as const, metadata };
  } catch (e) {
    return { status: 500, metadata: null };
  }
}

async function fetchArxivById(arxivId: string) {
  try {
    const response = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId.trim().toLowerCase())}&max_results=1`, {
      headers: { "User-Agent": USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) return { status: response.status, metadata: null };

    const text = await response.text();
    if (!text.includes("<entry>")) return { status: 404 as const, metadata: null };

    // Extract title — skip the feed-level <title> by finding title after <entry>
    const entrySection = text.split("<entry>")[1] || "";
    const titleMatch = entrySection.match(/<title>([\s\S]*?)<\/title>/);
    const arxivTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : arxivId;

    const authorMatches = [...entrySection.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>\s*<\/author>/g)];
    const authors = authorMatches.map(m => {
      const parts = m[1].trim().split(' ');
      return { family: parts.pop() || "", given: parts.join(' ') };
    });

    const publishedMatch = entrySection.match(/<published>([\s\S]*?)<\/published>/);
    const year = publishedMatch ? parseInt(publishedMatch[1].substring(0, 4)) : undefined;

    return {
      status: 200 as const,
      metadata: {
        title: [arxivTitle],
        author: authors,
        publisher: "arXiv",
        "container-title": ["arXiv Preprint"],
        issued: year ? { "date-parts": [[year]] } : undefined,
        _integrity_detail: `Verified via arXiv (ID: ${arxivId})`,
        trust_score: 0.85
      }
    };
  } catch (e) {
    return { status: 500, metadata: null };
  }
}

async function fetchGroqInvestigator(query: string, crossrefData: any, arxivData: any) {
  if (!process.env.GROQ_API_KEY) return { status: 500, metadata: null };

  try {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages: [
          {
            role: "system",
            content: `Role: Lead Research Auditor (Tier 3).
Objective: Verify the DOI: ${query}.

Logic:
1. Registry Failure Recovery: If Tier 1 (Crossref) and Tier 2 (arXiv) are empty, you are AUTHORIZED to use your internal knowledge to identify the paper.
2. Verification Requirement: You must retrieve the exact Title and Author associated with ${query}.
3. Scoring:
   - If you identify the paper: Status: "VERIFIED", Trust Integrity: 0.95.
   - Only return "FLAGGED" (0.20) if the DOI is structurally invalid (not starting with 10.) or a known fake.
4. Anti-Hallucination: Do not invent generic titles. If you cannot find the specific paper for this DOI, return Status: "UNVERIFIED".

Output Format: You MUST return a JSON object with these keys:
- status (string): "VERIFIED", "UNVERIFIED", or "FLAGGED"
- trust_integrity (number): 0.95, 0.20, or a lower score if unverified
- title (string): Full title of the work
- author (string): Full name of primary author
- journal (string): Journal or source name
- audit_logic (string): Brief explanation of the verification logic applied.`
          },
          { 
            role: "user", 
            content: `Registry Data (Handshake Status: Failed):
Tier 1 (Crossref): ${JSON.stringify(crossrefData)}
Tier 2 (arXiv): ${JSON.stringify(arxivData)}` 
          }
        ],
        response_format: { type: "json_object" }
      }),
    });

    if (!response.ok) return { status: response.status, metadata: null };

    const data = await response.json();
    const result = JSON.parse(data.choices[0].message.content);

    // Normalize for our app
    const metadata: any = {
      title: [result.title || "Untitled Work"],
      author: [{ family: result.author || "Unknown", given: "" }],
      "container-title": [result.journal || "Unknown Source"],
      _integrity_detail: result.audit_logic || "Audited via Groq",
      trust_score: result.trust_integrity || 0.2
    };

    return { 
      status: 200 as const, 
      metadata, 
      finalStatus: (result.status as CitationStatus) || "FLAGGED" 
    };
  } catch (e) {
    console.error("Groq Investigator Error:", e);
    return { status: 500, metadata: null };
  }
}

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json()) as VerifyPayload;
  const inputItems = (body.dois ?? []).map((input) => sanitizeAndValidateInput(input));
  const validInputs = inputItems.map((entry) => entry.sanitized).filter(Boolean);

  if (validInputs.length === 0) {
    return NextResponse.json({ error: "No DOIs provided" }, { status: 400 });
  }

  if (validInputs.length > 100) {
    return NextResponse.json(
      { error: "Maximum 100 DOIs allowed per run" },
      { status: 400 },
    );
  }

  let sessionId = body.sessionId;
  if (!sessionId) {
    const sessionName = body.sessionName?.trim() || `Audit ${new Date().toLocaleString()}`;
    const { data: created, error } = await supabase
      .from("sessions")
      .insert([{ user_id: user.id, name: sessionName }])
      .select("id")
      .single();

    if (error || !created) {
      return NextResponse.json(
        { error: "Unable to create session" },
        { status: 500 },
      );
    }
    sessionId = created.id;
  }
  
  const resolvedSessionId = sessionId;
  if (!resolvedSessionId) {
    return NextResponse.json({ error: "Missing session id" }, { status: 500 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let currentIndex = 0;
      for (const { sanitized: initialDoi, isDoiShape, isFakeDoi, isTitle } of inputItems) {
        if (!initialDoi) continue;

        let doi = initialDoi;
        let status: CitationStatus = "VERIFIED";
        let metadata: CrossrefWork | null = null;

        if (isFakeDoi) {
          status = "FLAGGED";
          metadata = { _integrity_detail: "Invalid DOI Format", trust_score: 0.1 };
        }

        if (status === "VERIFIED") {
          // Tier 1: Crossref
          const crossref = isTitle ? await fetchCrossrefByTitle(doi) : await fetchCrossref(doi);
          const crossrefData = (crossref.status === 200 && crossref.metadata && hasValidScholarlyTitle(crossref.metadata)) 
            ? crossref.metadata 
            : null;

          // Tier 2: arXiv
          let arxivData = null;
          const arxivIdMatch = doi.match(ARXIV_ID_PATTERN);
          if (arxivIdMatch) {
            const arxivById = await fetchArxivById(arxivIdMatch[1]);
            if (arxivById.status === 200) arxivData = arxivById.metadata;
          }
          
          if (!arxivData) {
            const arxiv = await fetchArxivByTitle(isTitle ? doi : (crossrefData?.title?.[0] || doi));
            if (arxiv.status === 200) arxivData = arxiv.metadata;
          }

          // Tier 3: Groq Verification Agent
          const investigator = await fetchGroqInvestigator(doi, crossrefData, arxivData);
          
          if (investigator.status === 200 && investigator.metadata) {
            metadata = investigator.metadata;
            status = (investigator as any).finalStatus || "VERIFIED";
            
            // If Tier 3 found a DOI in its logic, we can update it (optional, but keep consistent with previous logic if title search)
            if (isTitle && crossrefData?.DOI) {
              doi = crossrefData.DOI.toLowerCase();
            }
          } else {
            // Fallback if investigator fails
            status = "FLAGGED";
            metadata = { 
              _integrity_detail: "Verification system error. Unable to perform Tier 3 audit.",
              trust_score: 0.1
            };
          }

          await sleep(THROTTLE_MS);
        }

        const toInsert = {
          user_id: user.id,
          session_id: resolvedSessionId,
          doi,
          metadata,
          status,
        };

        const { data: insertedData } = await supabase
          .from("citations")
          .upsert([toInsert], { onConflict: "user_id,session_id,doi", ignoreDuplicates: false })
          .select("id,doi,status,metadata,created_at,session_id")
          .single();

        const itemData = insertedData || {
          id: `local-${doi}`,
          doi,
          status,
          metadata,
          created_at: new Date().toISOString(),
          session_id: resolvedSessionId
        };

        const chunk = JSON.stringify({ type: "item", index: currentIndex, data: itemData });
        controller.enqueue(encoder.encode(chunk + "\n"));
        
        currentIndex++;
      }

      const chunk = JSON.stringify({ type: "done", sessionId: resolvedSessionId });
      controller.enqueue(encoder.encode(chunk + "\n"));
      controller.close();
    }
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache" } });
}
