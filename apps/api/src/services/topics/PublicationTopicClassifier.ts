import { PublicationEmbed, PublicationTopic } from '@oomfy/shared';

export interface TopicCatalogEntry {
  id: string;
  slug: string;
  keywords: string[];
}

function normalizeText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractHashtags(normalized: string): Set<string> {
  const tags = new Set<string>();
  const matches = normalized.match(/#([a-z0-9_-]{2,40})/g) || [];
  for (const raw of matches) {
    const clean = raw.slice(1).replace(/_/g, '-');
    tags.add(clean);
    tags.add(clean.replace(/-/g, ''));
  }
  return tags;
}

export class PublicationTopicClassifier {
  public static classify(
    content: string | null | undefined,
    embeds: PublicationEmbed[] | undefined,
    catalog: TopicCatalogEntry[]
  ): PublicationTopic[] {
    if (catalog.length === 0) return [];
    const scores = new Map<string, { topic_id: string; slug: string; confidence: number }>();
    const setScore = (entry: TopicCatalogEntry, confidence: number) => {
      const prev = scores.get(entry.slug);
      if (!prev || confidence > prev.confidence) {
        scores.set(entry.slug, { topic_id: entry.id, slug: entry.slug, confidence });
      }
    };

    const bySlug = new Map(catalog.map((t) => [t.slug, t]));
    for (const emb of embeds || []) {
      if (emb.type === 'anilist' || emb.type === 'myanimelist') {
        const anime = bySlug.get('anime');
        if (anime) setScore(anime, 0.95);
      } else if (emb.type === 'spotify') {
        const music = bySlug.get('musica');
        if (music) setScore(music, 0.85);
      }
    }

    const normalized = content ? normalizeText(content) : '';
    if (normalized) {
      const hashtags = extractHashtags(normalized);
      for (const entry of catalog) {
        const compactSlug = entry.slug.replace(/-/g, '');
        if (hashtags.has(entry.slug) || hashtags.has(compactSlug)) {
          setScore(entry, 1.0);
          continue;
        }
        let keywordHits = 0;
        for (const kw of entry.keywords || []) {
          const normKw = normalizeText(kw).trim();
          if (!normKw) continue;
          const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(normKw)}(?=$|[^a-z0-9])`);
          if (pattern.test(normalized)) {
            keywordHits += 1;
            if (keywordHits >= 2) break;
          }
        }
        if (keywordHits > 0) {
          setScore(entry, keywordHits >= 2 ? 0.8 : 0.7);
        }
      }
    }

    return Array.from(scores.values())
      .sort((a, b) => b.confidence - a.confidence || a.slug.localeCompare(b.slug))
      .slice(0, 5);
  }
}
