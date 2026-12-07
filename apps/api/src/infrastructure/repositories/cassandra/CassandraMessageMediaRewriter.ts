import { CassandraDatabase } from '../../database/cassandra/CassandraDatabase.js';
import { CASSANDRA_TABLES } from '../../database/cassandra/CassandraSchemas.js';
import { RewrittenMediaAsset, StoredMessageMediaMeta } from '../chat/ChatRepositoryTypes.js';
import { CassandraChatHelper } from './CassandraChatHelper.js';

export class CassandraMessageMediaRewriter {
  private static table(name: string) {
    return CassandraDatabase.getDb().table<Record<string, any>>(name);
  }

  public static async rewriteChatMediaUrl(
    messageId: string,
    cloudinaryUrl: string,
    imgbb: RewrittenMediaAsset
  ): Promise<{ stillReferenced: boolean }> {
    const lookup = await this.table(CASSANDRA_TABLES.MESSAGE_LOOKUP).findOne({ message_id: messageId });
    if (!lookup?.chat_id || !lookup?.sort_key) return { stillReferenced: false };
    const key = { chat_id: String(lookup.chat_id), sort_key: String(lookup.sort_key) };
    const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne(key, { projection: { media_urls: 1, media_meta_json: 1 } });
    const urls: string[] = Array.isArray(row?.media_urls) ? row.media_urls.map(String) : [];
    if (!row || !urls.includes(cloudinaryUrl)) return { stillReferenced: false };
    const nextUrls = urls.map((u) => (u === cloudinaryUrl ? imgbb.url : u));
    const meta = CassandraChatHelper.parseJsonSafe<StoredMessageMediaMeta[]>(row.media_meta_json, []);
    const nextMeta = meta.map((m) => (m.url === cloudinaryUrl
      ? { ...m, url: imgbb.url, source: 'imgbb', delete_url: imgbb.delete_url, imgbb_id: imgbb.imgbb_id, cloudinary_public_id: null }
      : m));
    await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).updateOne(key, {
      $set: { media_urls: nextUrls, ...(meta.length ? { media_meta_json: JSON.stringify(nextMeta) } : {}) },
    });
    return { stillReferenced: true };
  }

  public static async rewriteQuotedPublicationImageUrl(
    publicationId: string,
    cloudinaryUrl: string,
    imgbbUrl: string
  ): Promise<number> {
    const refs = await this.table(CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION).find({ quoted_publication_id: publicationId }).toArray();
    let updated = 0;
    await CassandraChatHelper.runBounded(refs, 6, async (ref) => {
      const key = { chat_id: String(ref.chat_id), sort_key: String(ref.sort_key) };
      const row = await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).findOne(key, { projection: { quoted_publication_json: 1 } });
      const quote = CassandraChatHelper.parseJsonSafe<Record<string, any> | null>(row?.quoted_publication_json, null);
      if (!quote || !Array.isArray(quote.images)) return;
      let changed = false;
      const images = quote.images.map((img: any) => {
        if (img?.url !== cloudinaryUrl) return img;
        changed = true;
        return { ...img, url: imgbbUrl, source: 'imgbb', cloudinary_public_id: null };
      });
      if (!changed) return;
      await this.table(CASSANDRA_TABLES.MESSAGES_BY_CHAT).updateOne(key, { $set: { quoted_publication_json: JSON.stringify({ ...quote, images }) } });
      updated += 1;
    });
    return updated;
  }
}
