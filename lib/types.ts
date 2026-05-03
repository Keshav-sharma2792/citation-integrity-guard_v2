export type CitationStatus =
  | "VERIFIED"
  | "FLAGGED"
  | "PARTIAL_MATCH"
  | "PATTERN_MATCH"
  | "UNVERIFIED"
  | "Scanning...";

export type CitationRecord = {
  id: string;
  doi: string;
  status: CitationStatus;
  metadata: CrossrefWork | null;
  created_at: string;
  session_id: string;
};

export type SessionRecord = {
  id: string;
  name: string;
  created_at: string;
};

export type CrossrefWork = {
  DOI?: string;
  title?: string[];
  author?: Array<{ family?: string; given?: string }>;
  issued?: { "date-parts"?: number[][] };
  "container-title"?: string[];
  publisher?: string;
  volume?: string;
  issue?: string;
  page?: string;
  URL?: string;
  _integrity_detail?: string;
  trust_score?: number;
};
