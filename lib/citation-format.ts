import { Packer, Paragraph, TextRun, Document } from "docx";
import { saveAs } from "file-saver";
import type { CitationRecord, CrossrefWork } from "./types";

export type CitationStyle = "APA" | "MLA" | "Chicago" | "Harvard";

const getYear = (meta: CrossrefWork | null) =>
  meta?.issued?.["date-parts"]?.[0]?.[0]?.toString() ?? "n.d.";

const getTitle = (meta: CrossrefWork | null) =>
  meta?.title?.[0] ?? "Untitled work";

const getJournal = (meta: CrossrefWork | null) =>
  meta?.["container-title"]?.[0] ?? "Unknown source";

const getAuthors = (meta: CrossrefWork | null, style: CitationStyle) => {
  const authors = meta?.author ?? [];
  if (!authors.length) return "Unknown Author";
  if (authors.length >= 3) {
    const lead = authors[0];
    const leadName = lead?.family ?? lead?.given ?? "Unknown Author";
    return style === "MLA" ? `${leadName} et al.` : `${leadName}, et al.`;
  }
  return authors.map((author) => formatPerson(author.family, author.given, style)).join(", ");
};

const getAuthorsForCsv = (meta: CrossrefWork | null) => {
  const authors = meta?.author ?? [];
  if (!authors.length) return "Unknown Author";
  return authors
    .map((author) => [author.given, author.family].filter(Boolean).join(" ").trim())
    .join("; ");
};

function formatPerson(
  family: string | undefined,
  given: string | undefined,
  style: CitationStyle,
) {
  if (style === "MLA") {
    if (family && given) return `${family}, ${given}`;
    return family ?? given ?? "Unknown";
  }
  if (family && given) {
    const initials = given
      .split(/\s+/)
      .filter(Boolean)
      .map((part) => `${part[0]}.`)
      .join(" ");
    return `${family}, ${initials}`;
  }
  return family ?? given ?? "Unknown";
}

export function formatCitation(
  citation: CitationRecord,
  style: CitationStyle,
): string {
  const authors = getAuthors(citation.metadata, style);
  const year = getYear(citation.metadata);
  const title = getTitle(citation.metadata);
  const journal = getJournal(citation.metadata);

  if (style === "MLA") {
    return `${authors}. "${title}." ${journal}, ${year}. https://doi.org/${citation.doi}.`;
  }

  if (style === "Chicago") {
    return `${authors}. "${title}." ${journal} ${year}. https://doi.org/${citation.doi}.`;
  }

  if (style === "Harvard") {
    return `${authors} (${year}) '${title}', ${journal}. https://doi.org/${citation.doi}`;
  }

  return `${authors} (${year}). ${title}. ${journal}. https://doi.org/${citation.doi}`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export function formatCitationHtml(
  citation: CitationRecord,
  style: CitationStyle,
): string {
  const authors = escapeHtml(getAuthors(citation.metadata, style));
  const year = escapeHtml(getYear(citation.metadata));
  const title = escapeHtml(getTitle(citation.metadata));
  const journal = `<em>${escapeHtml(getJournal(citation.metadata))}</em>`;
  const doi = escapeHtml(citation.doi);

  if (style === "MLA") {
    return `${authors}. "${title}." ${journal}, ${year}. https://doi.org/${doi}.`;
  }

  if (style === "Chicago") {
    return `${authors}. "${title}." ${journal} ${year}. https://doi.org/${doi}.`;
  }

  if (style === "Harvard") {
    return `${authors} (${year}) '${title}', ${journal}. https://doi.org/${doi}`;
  }

  return `${authors} (${year}). ${title}. ${journal}. https://doi.org/${doi}`;
}

function sanitizeForBibTeX(value: string) {
  return value.replace(/[{}"]/g, "").trim();
}

export function downloadBib(citations: CitationRecord[]) {
  const content = citations
    .map((citation, index) => {
      const title = sanitizeForBibTeX(getTitle(citation.metadata));
      const authors = sanitizeForBibTeX(getAuthors(citation.metadata, "APA"));
      const year = getYear(citation.metadata);
      const journal = sanitizeForBibTeX(getJournal(citation.metadata));
      const key = `citation${index + 1}`;
      return `@article{${key},
  title = {${title}},
  author = {${authors}},
  journal = {${journal}},
  year = {${year}},
  doi = {${citation.doi}}
}`;
    })
    .join("\n\n");

  const blob = new Blob([content], { type: "application/x-bibtex" });
  saveAs(blob, "verified-citations.bib");
}

export async function downloadDocx(
  citations: CitationRecord[],
  style: CitationStyle,
) {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: `Citation Integrity Guard Export (${style})`,
                bold: true,
              }),
            ],
          }),
          ...citations.map(
            (citation) =>
              new Paragraph({
                children: [new TextRun(formatCitation(citation, style))],
                spacing: { after: 200 },
              }),
          ),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, "verified-citations.docx");
}

function toCsvCell(value: string) {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function downloadCsv(citations: CitationRecord[]) {
  const header = ["DOI", "Title", "Authors", "Year", "Integrity Status"];
  const rows = citations.map((citation) => [
    citation.doi,
    getTitle(citation.metadata),
    getAuthorsForCsv(citation.metadata),
    getYear(citation.metadata),
    citation.status,
  ]);

  const content = [header, ...rows]
    .map((row) => row.map((cell) => toCsvCell(String(cell))).join(","))
    .join("\n");

  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  saveAs(blob, "verified-citations.csv");
}
