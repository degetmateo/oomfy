import { describe, it, expect } from 'vitest';
import { PublicationTopicClassifier, TopicCatalogEntry } from '../src/services/topics/PublicationTopicClassifier.js';

const CATALOG: TopicCatalogEntry[] = [
  { id: 't1', slug: 'gaming', keywords: ['juego', 'nintendo', 'steam'] },
  { id: 't2', slug: 'arte-digital', keywords: ['ilustracion', 'dibujo', 'fanart'] },
  { id: 't3', slug: 'desarrollo-web', keywords: ['react', 'typescript', 'api'] },
  { id: 't4', slug: 'musica', keywords: ['cancion', 'album', 'spotify'] },
  { id: 't5', slug: 'anime', keywords: ['anime', 'manga', 'episodio'] },
  { id: 't6', slug: 'retro', keywords: ['retro', 'arcade', 'snes'] },
];

describe('PublicationTopicClassifier', () => {
  it('assigns confidence 1.0 for exact hashtags (including hyphenless slug)', () => {
    const res = PublicationTopicClassifier.classify('Nuevo dibujo #artedigital #gaming', [], CATALOG);
    expect(res).toEqual([
      { topic_id: 't2', slug: 'arte-digital', confidence: 1.0 },
      { topic_id: 't1', slug: 'gaming', confidence: 1.0 },
    ]);
  });

  it('detects anime and spotify embeds with high confidence', () => {
    const res = PublicationTopicClassifier.classify(
      'Escuchando esto',
      [
        { type: 'spotify', url: 'https://open.spotify.com/track/1' },
        { type: 'anilist', url: 'https://anilist.co/anime/1' },
      ],
      CATALOG
    );
    expect(res).toEqual([
      { topic_id: 't5', slug: 'anime', confidence: 0.95 },
      { topic_id: 't4', slug: 'musica', confidence: 0.85 },
    ]);
  });

  it('normalizes Spanish accents and boosts confidence on 2+ keyword hits', () => {
    const oneHit = PublicationTopicClassifier.classify('Hice una ilustración rápida hoy', [], CATALOG);
    expect(oneHit).toEqual([{ topic_id: 't2', slug: 'arte-digital', confidence: 0.7 }]);

    const twoHits = PublicationTopicClassifier.classify('Trabajando con React y TypeScript', [], CATALOG);
    expect(twoHits).toEqual([{ topic_id: 't3', slug: 'desarrollo-web', confidence: 0.8 }]);
  });

  it('caps result to at most 5 topics and returns empty when nothing matches', () => {
    const many = PublicationTopicClassifier.classify(
      '#gaming #arte-digital #desarrollo-web #musica #anime #retro',
      [],
      CATALOG
    );
    expect(many).toHaveLength(5);
    expect(PublicationTopicClassifier.classify('Hola mundo sin categoría clara', [], CATALOG)).toEqual([]);
  });
});
