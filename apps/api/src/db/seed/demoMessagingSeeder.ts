import { ChatService } from '../../services/chat/ChatService.js';
import { MessageService } from '../../services/chat/MessageService.js';
import { ReportService } from '../../services/reports/ReportService.js';
import { SeededUser } from './demoUsersData.js';

interface DmStep {
  sender: SeededUser;
  content: string;
  replyToPrev?: boolean;
  sharedPubId?: string;
}

async function seedConversation(a: SeededUser, b: SeededUser, steps: DmStep[]): Promise<number> {
  const { id: chatId } = await ChatService.getOrCreatePrivateChat(a, b.username);
  let lastId: string | null = null;
  for (const step of steps) {
    const msg = await MessageService.sendMessage(chatId, step.sender, {
      content: step.content,
      reply_to_id: step.replyToPrev ? lastId : null,
      shared_publication_id: step.sharedPubId ?? null,
    });
    lastId = msg.id;
  }
  return steps.length;
}

export async function seedDemoChatsAndReports(
  admin: SeededUser,
  usersByUsername: Map<string, SeededUser>,
  samplePubId?: string,
  reportPubId?: string
) {
  let chatsCount = 0;
  let messagesCount = 0;
  let reportsCount = 0;

  const get = (username: string) => usersByUsername.get(username);
  const luna = get('luna_dev');
  const kuro = get('pixel_kuro');
  const sofia = get('sofia_art');
  const tomas = get('tomas_astro');
  const nico = get('nico_gamer');
  const fede = get('fede_memes');

  if (luna) {
    messagesCount += await seedConversation(admin, luna, [
      { sender: luna, content: '¡Hola! Ya revisé el panel de moderación en el nuevo entorno local.' },
      { sender: admin, content: 'Buenísimo, ¿notaste algo raro en la timeline Para ti?', replyToPrev: true },
      { sender: luna, content: 'Todo fluido. Te comparto este post de Kuro que quedó muy bueno.', sharedPubId: samplePubId },
      { sender: luna, content: 'Avisame cuando quieras probar reportes en vivo.' },
    ]);
    chatsCount++;
  }
  if (kuro) {
    messagesCount += await seedConversation(admin, kuro, [
      { sender: kuro, content: 'Ey! Estoy preparando unos íconos pixel art para probar en emotes.' },
      { sender: admin, content: 'Genial, pasamelos cuando los tengas.' },
      { sender: kuro, content: 'Dale, te dejo un mensaje pendiente para testear el contador de no leídos.' },
    ]);
    chatsCount++;
  }
  if (sofia) {
    messagesCount += await seedConversation(admin, sofia, [
      { sender: admin, content: '¡Qué buenos bocetos subiste hoy!' },
      { sender: sofia, content: 'Muchas gracias, me encanta cómo quedan las luces en el tema oscuro de oomfy.' },
    ]);
    chatsCount++;
  }
  if (tomas) {
    messagesCount += await seedConversation(admin, tomas, [
      { sender: tomas, content: 'Cuando quieras armamos un hilo semanal de ciencia.' },
      { sender: admin, content: 'Re sí, se suma un montón de gente a esos temas.' },
    ]);
    chatsCount++;
  }
  if (luna && kuro) {
    messagesCount += await seedConversation(luna, kuro, [
      { sender: luna, content: 'Kuro, ¿en qué paleta hiciste tu último tileset?' },
      { sender: kuro, content: '12 tonos partiendo de negro #141414 y verde #00dc65!' },
    ]);
    chatsCount++;
  }
  if (nico && fede) {
    messagesCount += await seedConversation(nico, fede, [
      { sender: nico, content: '¿Sale otra partida de Valorant hoy?' },
      { sender: fede, content: 'Obvio, después de cenar entro.' },
    ]);
    chatsCount++;
  }

  if (luna && reportPubId) {
    await ReportService.createReport(luna, {
      target_type: 'publication', target_id: reportPubId, reason: 'spam',
      details: 'Reporte de prueba local para validar la vista de moderación.',
    });
    reportsCount++;
  }
  if (tomas && fede) {
    await ReportService.createReport(tomas, {
      target_type: 'user', target_id: fede.id, reason: 'other',
      details: 'Reporte de usuario de prueba para verificar filtros en /moderation y /admin.',
    });
    reportsCount++;
  }

  return { chatsCount, messagesCount, reportsCount };
}
