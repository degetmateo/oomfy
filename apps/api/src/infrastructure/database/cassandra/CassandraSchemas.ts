import { Table } from '@datastax/astra-db-ts';

export const CASSANDRA_TABLES = {
  CHATS: 'chats',
  PRIVATE_CHAT_PAIRS: 'private_chat_pairs',
  USER_CHATS: 'user_chats',
  MESSAGES_BY_CHAT: 'messages_by_chat',
  MESSAGE_LOOKUP: 'message_lookup',
  UNREAD_MESSAGES_BY_USER: 'unread_messages_by_user',
  MESSAGES_BY_SENDER: 'messages_by_sender',
  MESSAGES_BY_QUOTED_PUBLICATION: 'messages_by_quoted_publication',
} as const;

const ChatsSchema = Table.schema({
  columns: {
    chat_id: 'text', type: 'text', participant_ids: { type: 'list', valueType: 'text' },
    participants_json: 'text', last_message_json: 'text', created_at: 'timestamp', updated_at: 'timestamp',
  },
  primaryKey: { partitionBy: ['chat_id'] },
});

const PrivateChatPairsSchema = Table.schema({
  columns: { pair_key: 'text', chat_id: 'text', created_at: 'timestamp' },
  primaryKey: { partitionBy: ['pair_key'] },
});

const UserChatsSchema = Table.schema({
  columns: {
    user_id: 'text', chat_id: 'text', type: 'text', participant_ids: { type: 'list', valueType: 'text' },
    participants_json: 'text', last_message_json: 'text', created_at: 'timestamp', updated_at: 'timestamp',
  },
  primaryKey: { partitionBy: ['user_id'], partitionSort: { chat_id: 1 } },
});

const MessagesByChatSchema = Table.schema({
  columns: {
    chat_id: 'text', sort_key: 'text', message_id: 'text', sender_id: 'text', sender_json: 'text',
    content: 'text', reply_to_id: 'text', reply_to_json: 'text', media_urls: { type: 'list', valueType: 'text' },
    media_meta_json: 'text', gif_url: 'text', embeds_json: 'text', quoted_publication_id: 'text',
    quoted_publication_json: 'text', status: 'text', created_at: 'timestamp', updated_at: 'timestamp',
  },
  primaryKey: { partitionBy: ['chat_id'], partitionSort: { sort_key: -1 } },
});

const MessageLookupSchema = Table.schema({
  columns: {
    message_id: 'text', chat_id: 'text', sort_key: 'text',
    sender_id: 'text', quoted_publication_id: 'text', created_at: 'timestamp',
  },
  primaryKey: { partitionBy: ['message_id'] },
});

const UnreadMessagesByUserSchema = Table.schema({
  columns: { user_id: 'text', chat_id: 'text', message_id: 'text', sort_key: 'text', created_at: 'timestamp' },
  primaryKey: { partitionBy: ['user_id'], partitionSort: { chat_id: 1, message_id: 1 } },
});

const MessagesBySenderSchema = Table.schema({
  columns: { sender_id: 'text', sort_key: 'text', message_id: 'text', chat_id: 'text', created_at: 'timestamp' },
  primaryKey: { partitionBy: ['sender_id'], partitionSort: { sort_key: -1 } },
});

const MessagesByQuotedPublicationSchema = Table.schema({
  columns: { quoted_publication_id: 'text', message_id: 'text', chat_id: 'text', sort_key: 'text' },
  primaryKey: { partitionBy: ['quoted_publication_id'], partitionSort: { message_id: 1 } },
});

export const ALL_CASSANDRA_TABLE_SPECS = [
  { name: CASSANDRA_TABLES.CHATS, definition: ChatsSchema },
  { name: CASSANDRA_TABLES.PRIVATE_CHAT_PAIRS, definition: PrivateChatPairsSchema },
  { name: CASSANDRA_TABLES.USER_CHATS, definition: UserChatsSchema },
  { name: CASSANDRA_TABLES.MESSAGES_BY_CHAT, definition: MessagesByChatSchema },
  { name: CASSANDRA_TABLES.MESSAGE_LOOKUP, definition: MessageLookupSchema },
  { name: CASSANDRA_TABLES.UNREAD_MESSAGES_BY_USER, definition: UnreadMessagesByUserSchema },
  { name: CASSANDRA_TABLES.MESSAGES_BY_SENDER, definition: MessagesBySenderSchema },
  { name: CASSANDRA_TABLES.MESSAGES_BY_QUOTED_PUBLICATION, definition: MessagesByQuotedPublicationSchema },
] as const;
