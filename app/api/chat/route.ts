import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const { citations, question, chatHistory = [] } = await req.json();

    if (!process.env.GROQ_API_KEY) {
      return NextResponse.json({ error: "Missing GROQ_API_KEY" }, { status: 500 });
    }

    const systemPrompt = `You are the Citation Integrity Guard 'Audit Consultant', an AI assistant powered by Groq. 
You help researchers understand why citations were flagged as Potential Hallucinations, Duplicate, or what Verified (Preprint/AI Search) means.
You are also an expert in academic formatting (APA, MLA, Chicago, Harvard). You can explain specific formatting rules or provide citations in custom formats if requested.

Here are the citations from the user's current session (Input / Status / Detail):
${(citations || []).map((c: any) => `- ${c.doi}: [${c.status}] ${c.metadata?._integrity_detail || "No additional detail"}`).join('\n')}

Answer the user's question concisely, highly professionally, and accurately based on this context. If they ask about formatting rules, provide clear, authoritative explanations.`;

    const messages = [
      { role: "system", content: systemPrompt },
      ...chatHistory,
      { role: "user", content: question },
    ];

    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        messages,
        max_tokens: 300,
        temperature: 0.3,
      }),
    });

    if (!response.ok) {
      const err = await response.text();
      console.error("Groq error:", err);
      return NextResponse.json({ error: "Failed to fetch from Groq" }, { status: response.status });
    }

    const data = await response.json();
    return NextResponse.json({ reply: data.choices[0].message.content });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
