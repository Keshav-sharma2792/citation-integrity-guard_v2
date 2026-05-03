import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import type { CitationStatus, CrossrefWork } from "@/lib/types";

const CROSSREF_BASE = "https://api.crossref.org/works/";
const ARXIV_ID_PATTERN = /^10\.48550\/arxiv\.(.+)$/i;
const THROTTLE_MS = 120;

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
        "User-Agent": "CitationAuditor/1.0 (mailto:keshav@reva.edu.in)",
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
    });

  if (response.status === 404) {
    return { status: 404 as const, metadata: null };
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
        "User-Agent": "CitationAuditor/1.0 (mailto:keshav@reva.edu.in)",
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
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
    const response = await fetch(`http://export.arxiv.org/api/query?search_query=${encodedQuery}&max_results=1`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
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
    const response = await fetch(`http://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId.trim().toLowerCase())}&max_results=1`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000)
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

async function fetchGroqInvestigator(query: string) {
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
        model: "llama3-70b-8192",
        messages: [
          {
            role: "system",
            content: `You are an academic auditor. Search your internal knowledge for this paper. 
            If it exists, provide the full Title, Authors, Year, and Journal in JSON format.
            Keys: title (string), authors (array of strings), journal (string), year (number), reasoning (string explaining why this is verified).
            If it does not exist or you are unsure, return { "hallucination": true }.`
          },
          { role: "user", content: `Investigate this citation: ${query}` }
        ],
        response_format: { type: "json_object" }
      }),
    });

    if (!response.ok) return { status: response.status, metadata: null };

    const data = await response.json();
    const result = JSON.parse(data.choices[0].message.content);

    if (result.hallucination) {
      return { status: 404, metadata: null };
    }

    // Normalize for our app
    const metadata: any = {
      title: [result.title || "Untitled"],
      author: (result.authors || []).map((name: string) => ({ family: name, given: "" })),
      "container-title": [result.journal || "Unknown Journal"],
      issued: { "date-parts": [[result.year || new Date().getFullYear()]] },
      _integrity_detail: result.reasoning || "Verified via Groq Investigator (Llama 3)",
      trust_score: 0.75
    };

    return { status: 200 as const, metadata };
  } catch (e) {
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
          const crossref = isTitle ? await fetchCrossrefByTitle(doi) : await fetchCrossref(doi);
          if (crossref.status === 200 && crossref.metadata && hasValidScholarlyTitle(crossref.metadata)) {
            status = "VERIFIED";
            metadata = crossref.metadata;
            metadata = { ...(metadata || {}), _integrity_detail: isTitle ? "Verified via Title Search" : "Verified via Crossref Registry" };
            if (isTitle && metadata.DOI) {
               doi = metadata.DOI.toLowerCase();
            }
          } else {
            // Check if this is an ArXiv DOI (10.48550/arxiv.XXXX)
            const arxivIdMatch = doi.match(ARXIV_ID_PATTERN);
            
            // Tier 2a: ArXiv by ID (if DOI is an arxiv prefix)
            if (arxivIdMatch) {
              const arxivById = await fetchArxivById(arxivIdMatch[1]);
              if (arxivById.status === 200) {
                status = "VERIFIED";
                metadata = arxivById.metadata;
              }
            }
            
            // Tier 2b: ArXiv by title search
            if (status === "VERIFIED" && !metadata) {
              const arxiv = await fetchArxivByTitle(doi); 
              if (arxiv.status === 200) {
                status = "VERIFIED";
                metadata = { ...(arxiv.metadata || {}), _integrity_detail: "Verified via arXiv Preprint" };
              }
            }
            
            // Tier 3: Groq Investigator
            if (status === "VERIFIED" && !metadata) {
              const investigator = await fetchGroqInvestigator(doi);
              if (investigator.status === 200) {
                status = "VERIFIED";
                metadata = investigator.metadata;
              }
            }
            
            // Final: FLAGGED if nothing found
            if (!metadata) {
              status = "FLAGGED";
              metadata = { 
                _integrity_detail: "Investigation Complete: This citation could not be verified across any major registry or deep AI search. It is confirmed as a likely hallucination.",
                trust_score: 0.2
              };
            }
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
