export type LegalDocKey = 'terms' | 'privacy';

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

export interface LegalDocument {
  key: LegalDocKey;
  title: string;
  updated_at_label: string;
  description: string;
  sections: LegalSection[];
  updated_at: string;
  updated_by_username?: string | null;
}
