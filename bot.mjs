/**
 * Toki Bot - Мафия
 * Полноценная игра в мафию через Toki Bot API
 */

import { TokiAPI, LongPoller, Buttons, Keyboard } from './toki-api.mjs';
import { 
  GameRoom, 
  RoomManager, 
  roomManager, 
  ROLES, 
  PHASES, 
  MESSAGES 
} from './game.mjs';

// Токен из переменной окружения
const TOKEN = process.env.TOKI_BOT_TOKEN;

// Канал для обязательной подписки
const REQUIRED_CHANNEL = 'mafiainfo'; // @mafiainfo

// Включить/выключить проверку подписки
const CHECK_SUBSCRIPTION = false; // Установить true для включения

if (!TOKEN) {
  console.error('Error: TOKI_BOT_TOKEN not set in environment');
  process.exit(1);
}

// API клиент
const api = new TokiAPI(TOKEN);

// Хранилище состояний пользователей
const userStates = new Map(); // userId -> { state, data }

// Хранилище последних сообщений для удаления
const lastMessages = new Map(); // userId -> messageId

// Кэш проверки подписки (userId -> timestamp)
const subscriptionCache = new Map();
const CACHE_DURATION = 5 * 60 * 1000; // 5 минут

// Состояния
const STATES = {
  MAIN_MENU: 'main_menu',
  IN_ROOM: 'in_room',
  GAME_VOTING: 'game_voting',
  GAME_NIGHT: 'game_night',
  WAITING_ROLE: 'waiting_role',
};

// Эмодзи для игры
const EMOJI = {
  // Роли
  [ROLES.MAFIA]: '🔫',
  [ROLES.DON]: '🎩',
  [ROLES.CITIZEN]: '👤',
  [ROLES.DOCTOR]: '💊',
  [ROLES.SHERIFF]: '🔍',
  [ROLES.HOOKER]: '💋',
  
  // Статусы
  ALIVE: '✅',
  DEAD: '💀',
  
  // Действия
  KILL: '🔪',
  HEAL: '💉',
  CHECK: '🔎',
  BLOCK: '🚫',
  
  // Разное
  NEW: '🆕',
  LIST: '📋',
  DOOR: '🚪',
  KEY: '🔑',
  PLAY: '▶️',
  STOP: '⏹️',
  USERS: '👥',
  CLOCK: '⏰',
  MOON: '🌙',
  SUN: '☀️',
  SKULL: '💀',
  TROPHY: '🏆',
  REFRESH: '🔄',
  BACK: '🔙',
};

/**
 * Проверка подписки пользователя на канал
 */
async function checkSubscription(userId) {
  // Если проверка отключена, всегда возвращаем true
  if (!CHECK_SUBSCRIPTION) {
    return true;
  }
  
  // Проверяем кэш
  const cached = subscriptionCache.get(userId);
  if (cached && (Date.now() - cached.time) < CACHE_DURATION) {
    return cached.subscribed;
  }
  
  try {
    const result = await api.checkChatMember(userId, REQUIRED_CHANNEL);
    
    if (result.ok && result.data) {
      // Статусы, означающие что пользователь подписан
      const subscribedStatuses = ['member', 'administrator', 'creator'];
      const isSubscribed = subscribedStatuses.includes(result.data.status);
      
      // Сохраняем в кэш
      subscriptionCache.set(userId, { time: Date.now(), subscribed: isSubscribed });
      
      return isSubscribed;
    }
    
    return false;
  } catch (error) {
    console.error('Subscription check error:', error);
    return false;
  }
}

/**
 * Отправить сообщение и сохранить ID для последующего удаления
 */
async function sendAndSave(chatId, text, keyboard = null, options = {}) {
  let result;
  if (keyboard) {
    result = await api.sendMessageWithButtons(chatId, text, keyboard, options);
  } else {
    result = await api.sendMessage(chatId, text, options);
  }
  
  if (result.ok && result.data?.id) {
    lastMessages.set(chatId, result.data.id);
  }
  
  return result;
}

/**
 * Удалить предыдущее сообщение пользователя
 */
async function deleteLastMessage(chatId) {
  const lastMsgId = lastMessages.get(chatId);
  if (lastMsgId) {
    await api.deleteMessage(lastMsgId);
    lastMessages.delete(chatId);
  }
}

/**
 * Показать экран требования подписки
 */
async function showSubscriptionRequired(chatId) {
  const keyboard = new Keyboard()
    .url('📢 Подписаться на канал', `https://toki.biz/${REQUIRED_CHANNEL}`)
    .newRow()
    .callback('✅ Я подписался', 'check_subscription')
    .build();
  
  await sendAndSave(
    chatId,
    `🔔 *Требуется подписка!*\n\n` +
    `Для использования бота необходимо подписаться на наш канал:\n\n` +
    `📢 @${REQUIRED_CHANNEL}\n\n` +
    `После подписки нажмите кнопку ниже.`,
    keyboard
  );
}

/**
 * Обработка команды /start
 */
async function handleStart(update, deletePrevious = true) {
  const { user, chat_id } = update;
  
  // Проверяем подписку
  const isSubscribed = await checkSubscription(user.id);
  
  if (!isSubscribed) {
    if (deletePrevious) {
      await deleteLastMessage(chat_id);
    }
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  if (deletePrevious) {
    await deleteLastMessage(chat_id);
  }
  
  const keyboard = new Keyboard()
    .callback(`${EMOJI.NEW} Создать комнату`, 'room_create')
    .newRow()
    .callback(`${EMOJI.LIST} Список комнат`, 'room_list')
    .newRow()
    .callback(`${EMOJI.KEY} Войти по коду`, 'room_join_code')
    .newRow()
    .callback('❓ Помощь', 'help')
    .build();
  
  await sendAndSave(
    chat_id,
    `🎲 *Добро пожаловать в МАФИЮ!*\n\n` +
    `Это классическая игра в мафию.\n\n` +
    `*Доступные роли:*\n` +
    `${EMOJI[ROLES.MAFIA]} Мафия — убивает ночью\n` +
    `${EMOJI[ROLES.DON]} Дон — глава мафии, проверяет на шерифа\n` +
    `${EMOJI[ROLES.CITIZEN]} Мирный житель — голосует днём\n` +
    `${EMOJI[ROLES.DOCTOR]} Доктор — спасает от убийства\n` +
    `${EMOJI[ROLES.SHERIFF]} Шериф — проверяет игроков ночью\n` +
    `${EMOJI[ROLES.HOOKER]} Любовница — блокирует игрока\n\n` +
    `Минимум игроков: 4\n` +
    `Максимум игроков: 12`,
    keyboard,
    { parse_mode: 'Markdown' }
  );
  
  userStates.set(user.id, { state: STATES.MAIN_MENU, data: {} });
}

/**
 * Обработка помощи
 */
async function handleHelp(update) {
  const { user, chat_id } = update;
  
  // Проверяем подписку
  const isSubscribed = await checkSubscription(user.id);
  if (!isSubscribed) {
    await deleteLastMessage(chat_id);
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  await deleteLastMessage(chat_id);
  
  const keyboard = new Keyboard()
    .callback(`${EMOJI.BACK} Назад`, 'main_menu')
    .build();
  
  await sendAndSave(
    chat_id,
    `📖 *Правила игры МАФИЯ*\n\n` +
    `*Цель игры:*\n` +
    `• Город должен найти и казнить всю мафию\n` +
    `• Мафия должна убить всех мирных жителей\n\n` +
    `*Ход игры:*\n` +
    `1. День — обсуждение и голосование\n` +
    `2. Ночь — специальные действия ролей\n\n` +
    `*Роли:*\n` +
    `${EMOJI[ROLES.MAFIA]} *Мафия* — выбирает жертву ночью\n` +
    `${EMOJI[ROLES.DON]} *Дон* — знает мафию, проверяет на шерифа\n` +
    `${EMOJI[ROLES.CITIZEN]} *Мирный* — голосует на суде\n` +
    `${EMOJI[ROLES.DOCTOR]} *Доктор* — спасает одного игрока за ночь\n` +
    `${EMOJI[ROLES.SHERIFF]} *Шериф* — проверяет игроков на мафию\n` +
    `${EMOJI[ROLES.HOOKER]} *Любовница* — блокирует действие игрока\n\n` +
    `*Команды бота:*\n` +
    `/start — Главное меню\n` +
    `/help — Правила игры\n` +
    `/leave — Выйти из комнаты`,
    keyboard,
    { parse_mode: 'Markdown' }
  );
}

/**
 * Обработка команды /leave
 */
async function handleLeave(update) {
  const { user, chat_id } = update;
  
  // Проверяем подписку
  const isSubscribed = await checkSubscription(user.id);
  if (!isSubscribed) {
    await deleteLastMessage(chat_id);
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  await deleteLastMessage(chat_id);
  
  const result = roomManager.leaveRoom(user.id);
  
  if (result.success) {
    userStates.set(user.id, { state: STATES.MAIN_MENU, data: {} });
    await handleStart(update, false);
  } else {
    await sendAndSave(chat_id, `❌ ${result.error}`);
  }
}

/**
 * Создание комнаты
 */
async function handleCreateRoom(update) {
  const { user, chat_id } = update;
  
  // Проверяем подписку
  const isSubscribed = await checkSubscription(user.id);
  if (!isSubscribed) {
    await deleteLastMessage(chat_id);
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  await deleteLastMessage(chat_id);
  
  const keyboard = new Keyboard()
    .callback('🔓 Публичная', 'room_create_public')
    .newRow()
    .callback('🔒 Приватная', 'room_create_private')
    .newRow()
    .callback(`${EMOJI.BACK} Назад`, 'main_menu')
    .build();
  
  await sendAndSave(
    chat_id,
    '🏠 *Создание комнаты*\n\nВыберите тип комнаты:',
    keyboard
  );
}

/**
 * Создание публичной комнаты
 */
async function handleCreatePublicRoom(update, userId, chatId) {
  await deleteLastMessage(chatId);
  
  const result = roomManager.createRoom(
    userId,
    update.user.name,
    update.user.username,
    false
  );
  
  if (!result.success) {
    await sendAndSave(chatId, `❌ ${result.error}`);
    return;
  }
  
  userStates.set(userId, { state: STATES.IN_ROOM, data: { roomId: result.room.roomId } });
  
  await sendRoomInfo(chatId, result.room, userId);
}

/**
 * Создание приватной комнаты
 */
async function handleCreatePrivateRoom(update, userId, chatId) {
  await deleteLastMessage(chatId);
  
  const result = roomManager.createRoom(
    userId,
    update.user.name,
    update.user.username,
    true
  );
  
  if (!result.success) {
    await sendAndSave(chatId, `❌ ${result.error}`);
    return;
  }
  
  userStates.set(userId, { state: STATES.IN_ROOM, data: { roomId: result.room.roomId } });
  
  await sendRoomInfo(chatId, result.room, userId, true);
}

/**
 * Отправка информации о комнате
 */
async function sendRoomInfo(chatId, room, userId, showCode = false) {
  const info = room.getInfo();
  const isOwner = info.owner.id === userId;
  
  let text = `🏠 *Комната*\n\n`;
  
  if (showCode && room.code) {
    text += `🔑 *Код для входа:* \`${room.code}\`\n\n`;
  }
  
  text += `*Игроки (${info.players.length}/${room.maxPlayers}):*\n`;
  
  for (const player of info.players) {
    const ownerIcon = player.isOwner ? ' 👑' : '';
    const deadIcon = !player.isAlive ? ` ${EMOJI.DEAD}` : '';
    text += `• ${player.name}${ownerIcon}${deadIcon}\n`;
  }
  
  const keyboard = new Keyboard();
  
  // Кнопка обновления для всех
  keyboard.callback(`${EMOJI.REFRESH} Обновить`, 'room_refresh');
  keyboard.newRow();
  
  if (isOwner && room.phase === PHASES.WAITING) {
    if (room.canStart()) {
      keyboard.callback(`${EMOJI.PLAY} Начать игру`, 'game_start');
      keyboard.newRow();
    }
    if (info.players.length > 1) {
      keyboard.callback(`${EMOJI.USERS} Кикнуть игрока`, 'room_kick_menu');
      keyboard.newRow();
    }
  }
  
  keyboard.callback(`${EMOJI.DOOR} Выйти`, 'room_leave');
  
  await sendAndSave(chatId, text, keyboard.build());
}

/**
 * Обновление информации о комнате
 */
async function handleRefreshRoom(update) {
  const { user, chat_id } = update;
  const room = roomManager.getUserRoom(user.id);
  
  if (!room) {
    await handleStart(update);
    return;
  }
  
  await deleteLastMessage(chat_id);
  await sendRoomInfo(chat_id, room, user.id, room.isPrivate);
}

/**
 * Меню кика игроков
 */
async function showKickMenu(chatId, room, userId) {
  await deleteLastMessage(chatId);
  
  if (room.ownerId !== userId) {
    await sendAndSave(chatId, '❌ Только владелец может кикать игроков.');
    return;
  }
  
  const players = Array.from(room.players.values())
    .filter(p => p.userId !== userId);
  
  if (players.length === 0) {
    await sendAndSave(chatId, '❌ Нет игроков для кика.');
    return;
  }
  
  const keyboard = new Keyboard();
  
  for (const player of players) {
    keyboard.callback(`❌ ${player.name}`, `kick_${player.userId}`);
    keyboard.newRow();
  }
  
  keyboard.callback(`${EMOJI.BACK} Назад`, 'room_back');
  
  await sendAndSave(
    chatId,
    '👤 Выберите игрока для кика:',
    keyboard.build()
  );
}

/**
 * Кик игрока
 */
async function handleKickPlayer(update, kickerId, targetId, chatId) {
  const room = roomManager.getUserRoom(kickerId);
  
  if (!room) {
    await sendAndSave(chatId, '❌ Вы не в комнате.');
    return;
  }
  
  const result = roomManager.kickPlayer(kickerId, targetId);
  
  if (result.success) {
    await api.sendMessage(targetId, `❌ Вас исключили из комнаты.`);
    await sendRoomInfo(chatId, room, kickerId);
  } else {
    await sendAndSave(chatId, `❌ ${result.error}`);
  }
}

/**
 * Список публичных комнат
 */
async function handleRoomList(update) {
  const { user, chat_id } = update;
  
  // Проверяем подписку
  const isSubscribed = await checkSubscription(user.id);
  if (!isSubscribed) {
    await deleteLastMessage(chat_id);
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  await deleteLastMessage(chat_id);
  
  const rooms = roomManager.getPublicRooms();
  
  if (rooms.length === 0) {
    const keyboard = new Keyboard()
      .callback(`${EMOJI.NEW} Создать комнату`, 'room_create')
      .newRow()
      .callback(`${EMOJI.BACK} Назад`, 'main_menu')
      .build();
    
    await sendAndSave(
      chat_id,
      `${EMOJI.LIST} *Список комнат*\n\nНет открытых публичных комнат. Создайте свою!`,
      keyboard
    );
    return;
  }
  
  let text = `${EMOJI.LIST} *Список публичных комнат*\n\n`;
  const keyboard = new Keyboard();
  
  for (const room of rooms.slice(0, 6)) {
    const playerCount = room.players.length;
    const status = room.phase === PHASES.WAITING ? '⏳' : '🎮';
    text += `${status} ${room.owner.name} — ${playerCount} игроков\n`;
    keyboard.callback(
      `${status} ${room.owner.name} (${playerCount})`,
      `join_${room.id}`
    );
    keyboard.newRow();
  }
  
  keyboard.callback(`${EMOJI.REFRESH} Обновить`, 'room_list');
  keyboard.newRow();
  keyboard.callback(`${EMOJI.BACK} Назад`, 'main_menu');
  
  await sendAndSave(chat_id, text, keyboard.build());
}

/**
 * Вход по коду
 */
async function handleJoinByCode(update) {
  const { user, chat_id } = update;
  
  // Проверяем подписку
  const isSubscribed = await checkSubscription(user.id);
  if (!isSubscribed) {
    await deleteLastMessage(chat_id);
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  await deleteLastMessage(chat_id);
  
  userStates.set(update.user.id, { state: 'waiting_code', data: {} });
  
  const keyboard = new Keyboard()
    .callback(`${EMOJI.BACK} Отмена`, 'main_menu')
    .build();
  
  await sendAndSave(
    chat_id,
    `${EMOJI.KEY} *Вход по коду*\n\nВведите код приватной комнаты:`,
    keyboard
  );
}

/**
 * Присоединение к комнате
 */
async function handleJoinRoom(update, roomId, userId, chatId) {
  await deleteLastMessage(chatId);
  
  const result = roomManager.joinRoom(
    userId,
    update.user.name,
    update.user.username,
    roomId
  );
  
  if (!result.success) {
    await sendAndSave(chatId, `❌ ${result.error}`);
    return;
  }
  
  userStates.set(userId, { state: STATES.IN_ROOM, data: { roomId: result.room.roomId } });
  
  await sendRoomInfo(chatId, result.room, userId);
}

/**
 * Начало игры
 */
async function handleStartGame(update, userId, chatId) {
  const room = roomManager.getUserRoom(userId);
  
  if (!room) {
    await sendAndSave(chatId, '❌ Вы не в комнате.');
    return;
  }
  
  if (room.ownerId !== userId) {
    await sendAndSave(chatId, '❌ Только владелец может начать игру.');
    return;
  }
  
  const result = room.startGame();
  
  if (!result.success) {
    await sendAndSave(chatId, `❌ ${result.error}`);
    return;
  }
  
  // Отправляем каждому игроку его роль
  for (const [playerId, player] of room.players) {
    const roleInfo = room.getPlayerRoleInfo(playerId);
    let roleText = `🎭 *Ваша роль: ${roleInfo.roleName}*\n\n`;
    
    // Описание роли
    switch (player.role) {
      case ROLES.MAFIA:
        roleText += 'Вы — мафия. Ночью выбирайте жертву для убийства.';
        break;
      case ROLES.DON:
        roleText += 'Вы — Дон мафии. Ночью выбирайте жертву и проверяйте игроков на шерифа.';
        break;
      case ROLES.CITIZEN:
        roleText += 'Вы — мирный житель. Голосуйте днём, чтобы найти мафию.';
        break;
      case ROLES.DOCTOR:
        roleText += 'Вы — доктор. Ночью спасайте игроков от убийства мафии.';
        break;
      case ROLES.SHERIFF:
        roleText += 'Вы — шериф. Ночью проверяйте игроков на принадлежность к мафии.';
        break;
      case ROLES.HOOKER:
        roleText += 'Вы — любовница. Ночью блокируйте игрока, лишая его действия.';
        break;
    }
    
    // Если мафия, показываем соратников
    if (roleInfo.teammates && roleInfo.teammates.length > 0) {
      roleText += `\n\n🔫 *Ваши соратники:*\n`;
      for (const mate of roleInfo.teammates) {
        roleText += `• ${mate.name} (${MESSAGES.RU[mate.role]})\n`;
      }
    }
    
    await api.sendMessage(playerId, roleText);
  }
  
  // Уведомляем о начале дня
  await broadcastGameStatus(room, chatId);
}

/**
 * Рассылка статуса игры всем игрокам
 */
async function broadcastGameStatus(room, excludeChatId = null) {
  const alivePlayers = room.getAlivePlayers();
  const deadPlayers = room.getDeadPlayers();
  
  for (const [playerId, player] of room.players) {
    if (playerId === excludeChatId) continue;
    
    // Удаляем предыдущее сообщение
    await deleteLastMessage(playerId);
    
    let text = '';
    const keyboard = new Keyboard();
    
    if (room.phase === PHASES.DAY_DISCUSSION) {
      text = `${EMOJI.SUN} *День ${room.day} — Обсуждение*\n\n`;
      text += `*Живые игроки (${alivePlayers.length}):*\n`;
      for (const p of alivePlayers) {
        text += `• ${p.name}\n`;
      }
      
      if (deadPlayers.length > 0) {
        text += `\n*Погибшие:*\n`;
        for (const p of deadPlayers) {
          text += `${EMOJI.DEAD} ${p.name} — ${MESSAGES.RU[p.role]}\n`;
        }
      }
      
      text += `\n⏰ Обсудите, кто может быть мафией!`;
      
      keyboard.callback(`${EMOJI.REFRESH} Обновить`, 'game_refresh');
      keyboard.newRow();
      
      if (player.isAlive) {
        keyboard.callback('🗳️ Начать голосование', 'vote_start');
      }
    } else if (room.phase === PHASES.DAY_VOTING) {
      text = `${EMOJI.SUN} *День ${room.day} — Голосование*\n\n`;
      text += `Выберите игрока для казни:\n\n`;
      
      for (const p of alivePlayers) {
        if (p.userId !== player.userId && p.isAlive) {
          const votes = p.votes || 0;
          keyboard.callback(`${p.name} (${votes})`, `vote_${p.userId}`).newRow();
        }
      }
      
      keyboard.callback(`${EMOJI.REFRESH} Обновить`, 'game_refresh').newRow();
      keyboard.callback('✅ Завершить голосование', 'vote_end').newRow();
      keyboard.callback('❌ Пропустить', 'vote_skip');
    } else if (room.phase === PHASES.NIGHT) {
      if (player.isAlive && player.role !== ROLES.CITIZEN) {
        text = `${EMOJI.MOON} *Ночь ${room.day}*\n\n`;
        text += `Ваша роль: ${EMOJI[player.role]} ${MESSAGES.RU[player.role]}\n\n`;
        text += `Выберите цель для действия:\n`;
        
        for (const p of alivePlayers) {
          if (p.userId !== player.userId) {
            keyboard.callback(`${p.name}`, `night_${p.userId}`).newRow();
          }
        }
        
        keyboard.callback(`${EMOJI.REFRESH} Обновить`, 'game_refresh').newRow();
        keyboard.callback('✅ Пропустить ход', 'night_skip').newRow();
        keyboard.callback('🌅 Завершить ночь', 'night_end');
      } else {
        text = `${EMOJI.MOON} *Ночь ${room.day}*\n\n`;
        text += `Спите спокойно... Или нет? 😈`;
        
        keyboard.callback(`${EMOJI.REFRESH} Обновить`, 'game_refresh').newRow();
        
        // Для мирных жителей показываем кнопку завершения
        if (player.isAlive) {
          keyboard.callback('🌅 Завершить ночь', 'night_end');
        }
      }
    }
    
    await sendAndSave(playerId, text, keyboard.build());
  }
}

/**
 * Обновление статуса игры
 */
async function handleGameRefresh(update) {
  const { user, chat_id } = update;
  const room = roomManager.getUserRoom(user.id);
  
  if (!room) {
    await handleStart(update);
    return;
  }
  
  await broadcastGameStatus(room, null);
}

/**
 * Обработка голосования
 */
async function handleVote(update, voterId, targetId) {
  const room = roomManager.getUserRoom(voterId);
  
  if (!room || room.phase !== PHASES.DAY_VOTING) {
    await api.answerCallback(update.id, '❌ Сейчас не время для голосования');
    return;
  }
  
  const result = room.vote(voterId, targetId);
  
  if (result.success) {
    await api.answerCallback(update.id, `✅ Голос записан`);
    
    // Обновляем интерфейсы для всех
    await broadcastGameStatus(room, null);
    
    // Проверяем, все ли проголосовали
    const alivePlayers = room.getAlivePlayers();
    const votedCount = alivePlayers.filter(p => p.votedFor).length;
    
    if (votedCount === alivePlayers.length) {
      // Все проголосовали - завершаем
      const voteResult = room.endVoting();
      
      if (voteResult.executed) {
        await broadcastMessage(room, 
          `${EMOJI.SKULL} ${voteResult.executed.name} был казнён!\n` +
          `Роль: ${MESSAGES.RU[voteResult.executed.role]}`
        );
      } else {
        await broadcastMessage(room, 'Голосование не выявило жертву. Никто не казнён.');
      }
      
      if (voteResult.gameOver) {
        await handleGameOver(room, voteResult.winner);
      } else {
        // Переход к ночи
        room.startNight();
        await broadcastMessage(room, `${EMOJI.MOON} Наступает ночь...`);
        await broadcastGameStatus(room);
      }
    }
  } else {
    await api.answerCallback(update.id, `❌ ${result.error}`);
  }
}

/**
 * Начало голосования
 */
async function handleStartVoting(update, userId) {
  const room = roomManager.getUserRoom(userId);
  
  if (!room) {
    await api.answerCallback(update.id, '❌ Вы не в игре');
    return;
  }
  
  const result = room.startVoting();
  
  if (result.success) {
    await broadcastMessage(room, `${EMOJI.SUN} Начинается голосование!`);
    await broadcastGameStatus(room);
  }
}

/**
 * Завершение голосования
 */
async function handleEndVoting(update, userId) {
  const room = roomManager.getUserRoom(userId);
  
  if (!room) {
    return;
  }
  
  const voteResult = room.endVoting();
  
  if (voteResult.executed) {
    await broadcastMessage(room, 
      `${EMOJI.SKULL} ${voteResult.executed.name} был казнён!\n` +
      `Роль: ${MESSAGES.RU[voteResult.executed.role]}`
    );
  } else {
    await broadcastMessage(room, 'Голосование не выявило жертву.');
  }
  
  if (voteResult.gameOver) {
    await handleGameOver(room, voteResult.winner);
  } else {
    room.startNight();
    await broadcastMessage(room, `${EMOJI.MOON} Наступает ночь...`);
    await broadcastGameStatus(room);
  }
}

/**
 * Завершение ночи
 */
async function handleEndNight(update, userId) {
  const room = roomManager.getUserRoom(userId);
  
  if (!room || room.phase !== PHASES.NIGHT) {
    await api.answerCallback(update.id, '❌ Сейчас не ночь');
    return;
  }
  
  const nightResult = room.endNight();
  
  // Утреннее объявление
  let morningText = `${EMOJI.SUN} *Наступает день ${room.day}*\n\n`;
  
  if (nightResult.killed) {
    morningText += `${EMOJI.SKULL} ${nightResult.killed.name} был убит ночью!\n`;
    morningText += `Роль: ${MESSAGES.RU[nightResult.killed.role]}\n`;
  } else if (nightResult.saved) {
    morningText += `💊 Кто-то был спасён доктором этой ночью!\n`;
  } else {
    morningText += `Тихая ночь — никто не пострадал.\n`;
  }
  
  if (nightResult.blocked && nightResult.blocked.length > 0) {
    morningText += `\n🚫 Заблокированы: ${nightResult.blocked.map(p => p.name).join(', ')}\n`;
  }
  
  if (nightResult.gameOver) {
    await broadcastMessage(room, morningText);
    await handleGameOver(room, nightResult.winner);
  } else {
    await broadcastMessage(room, morningText);
    await broadcastGameStatus(room);
  }
  
  await api.answerCallback(update.id);
}

/**
 * Ночное действие
 */
async function handleNightAction(update, actorId, targetId) {
  const room = roomManager.getUserRoom(actorId);
  
  if (!room || room.phase !== PHASES.NIGHT) {
    await api.answerCallback(update.id, '❌ Сейчас не ночь');
    return;
  }
  
  const player = room.players.get(actorId);
  if (!player || !player.isAlive) {
    await api.answerCallback(update.id, '❌ Вы не можете действовать');
    return;
  }
  
  let action;
  switch (player.role) {
    case ROLES.MAFIA:
    case ROLES.DON:
      action = 'mafia_kill';
      break;
    case ROLES.DOCTOR:
      action = 'doctor_heal';
      break;
    case ROLES.SHERIFF:
      action = 'sheriff_check';
      break;
    case ROLES.HOOKER:
      action = 'hooker_block';
      break;
    default:
      await api.answerCallback(update.id, '❌ У вас нет ночных действий');
      return;
  }
  
  const result = room.nightAction(actorId, action, targetId);
  
  if (result.success) {
    const target = room.players.get(targetId);
    await api.answerCallback(update.id, `✅ Действие на ${target?.name || 'игрока'} выполнено`);
    
    // Для шерифа показываем результат проверки
    if (player.role === ROLES.SHERIFF) {
      const checkResult = room.sheriffChecks.get(targetId);
      if (checkResult) {
        await api.sendMessage(actorId, 
          `🔍 *Результат проверки:*\n${target.name} — ` +
          (checkResult === 'mafia' ? '🔴 МАФИЯ!' : '🟢 Мирный житель')
        );
      }
    }
    
    // Для Дона показываем результат проверки на шерифа
    if (player.role === ROLES.DON) {
      const donResult = room.donCheck(actorId, targetId);
      if (donResult.success) {
        await api.sendMessage(actorId,
          `🔍 *Результат проверки:*\n${target.name} — ` +
          (donResult.isSheriff ? '🔴 ШЕРИФ!' : '🟢 Не шериф')
        );
      }
    }
  } else {
    await api.answerCallback(update.id, `❌ ${result.error}`);
  }
}

/**
 * Рассылка сообщения всем игрокам
 */
async function broadcastMessage(room, message) {
  for (const playerId of room.players.keys()) {
    await api.sendMessage(playerId, message);
  }
}

/**
 * Обработка окончания игры
 */
async function handleGameOver(room, winner) {
  room.phase = PHASES.GAME_OVER;
  
  let text = `${EMOJI.TROPHY} *Игра окончена!*\n\n`;
  
  if (winner === 'mafia') {
    text += '🔴 *МАФИЯ ПОБЕДИЛА!*\n\n';
  } else {
    text += '🟢 *ГОРОД ПОБЕДИЛ!*\n\n';
  }
  
  text += '*Роли игроков:*\n';
  
  for (const player of room.players.values()) {
    const status = player.isAlive ? EMOJI.ALIVE : EMOJI.DEAD;
    text += `${status} ${player.name} — ${MESSAGES.RU[player.role]}\n`;
  }
  
  // Кнопка для возврата в меню
  const keyboard = new Keyboard()
    .callback(`${EMOJI.BACK} В главное меню`, 'main_menu')
    .build();
  
  for (const playerId of room.players.keys()) {
    await deleteLastMessage(playerId);
    await sendAndSave(playerId, text, keyboard.build());
    userStates.set(playerId, { state: STATES.MAIN_MENU, data: {} });
  }
  
  roomManager.rooms.delete(room.roomId);
}

/**
 * Обработка callback-кнопок
 */
async function handleCallback(update) {
  const { user, chat_id, data } = update;
  const userId = user.id;
  
  // Парсим действие
  const parts = data.split('_');
  const action = parts[0];
  const args = parts.slice(1).join('_');
  
  console.log(`Callback: ${data} from user ${userId}`);
  
  // Ответ на callback (без текста)
  await api.answerCallback(update.id);
  
  switch (data) {
    case 'check_subscription':
      // Проверка подписки после нажатия кнопки
      const isNowSubscribed = await checkSubscription(userId);
      if (isNowSubscribed) {
        await handleStart(update);
      } else {
        await api.answerCallback(update.id, '❌ Вы ещё не подписались на канал');
      }
      break;
      
    case 'main_menu':
      await handleStart(update);
      break;
      
    case 'help':
      await handleHelp(update);
      break;
      
    case 'room_create':
      await handleCreateRoom(update);
      break;
      
    case 'room_create_public':
      await handleCreatePublicRoom(update, userId, chat_id);
      break;
      
    case 'room_create_private':
      await handleCreatePrivateRoom(update, userId, chat_id);
      break;
      
    case 'room_list':
      await handleRoomList(update);
      break;
      
    case 'room_join_code':
      await handleJoinByCode(update);
      break;
      
    case 'room_leave':
      await handleLeave(update);
      break;
      
    case 'room_refresh':
      await handleRefreshRoom(update);
      break;
      
    case 'room_kick_menu':
      const kickRoom = roomManager.getUserRoom(userId);
      if (kickRoom) {
        await showKickMenu(chat_id, kickRoom, userId);
      }
      break;
      
    case 'room_back':
      const backRoom = roomManager.getUserRoom(userId);
      if (backRoom) {
        await sendRoomInfo(chat_id, backRoom, userId);
      }
      break;
      
    case 'game_start':
      await handleStartGame(update, userId, chat_id);
      break;
      
    case 'game_refresh':
      await handleGameRefresh(update);
      break;
      
    case 'vote_start':
      await handleStartVoting(update, userId);
      break;
      
    case 'vote_end':
      await handleEndVoting(update, userId);
      break;
      
    case 'vote_skip':
      // Пропуск голосования
      break;
      
    case 'night_skip':
      // Пропуск ночного действия
      await api.answerCallback(update.id, '⏭️ Ход пропущен');
      break;
      
    case 'night_end':
      // Завершение ночи вручную
      await handleEndNight(update, userId);
      break;
      
    default:
      // Обработка составных действий
      if (action === 'join') {
        await handleJoinRoom(update, args, userId, chat_id);
      } else if (action === 'kick') {
        await handleKickPlayer(update, userId, args, chat_id);
      } else if (action === 'vote') {
        await handleVote(update, userId, args);
      } else if (action === 'night') {
        await handleNightAction(update, userId, args);
      }
  }
}

/**
 * Обработка текстовых сообщений
 */
async function handleMessage(update) {
  const { user, chat_id, text } = update;
  const userId = user.id;
  
  console.log(`Message: ${text} from user ${userId}`);
  
  // Команды
  if (text.startsWith('/')) {
    const command = text.split(' ')[0];
    
    switch (command) {
      case '/start':
        await handleStart(update);
        return;
      case '/help':
        await handleHelp(update);
        return;
      case '/leave':
        await handleLeave(update);
        return;
    }
  }
  
  // Проверяем подписку для всех остальных действий
  const isSubscribed = await checkSubscription(userId);
  if (!isSubscribed) {
    await deleteLastMessage(chat_id);
    await showSubscriptionRequired(chat_id);
    return;
  }
  
  // Проверяем состояние пользователя
  const state = userStates.get(userId);
  
  if (state?.state === 'waiting_code') {
    // Ввод кода приватной комнаты
    await deleteLastMessage(chat_id);
    
    const result = roomManager.joinRoom(userId, user.name, user.username, text);
    
    if (result.success) {
      userStates.set(userId, { state: STATES.IN_ROOM, data: { roomId: result.room.roomId } });
      await sendRoomInfo(chat_id, result.room, userId, true);
    } else {
      const keyboard = new Keyboard()
        .callback(`${EMOJI.BACK} Назад`, 'main_menu')
        .build();
      await sendAndSave(chat_id, `❌ ${result.error}`, keyboard);
    }
    
    return;
  }
  
  // Если игрок в комнате во время обсуждения
  const room = roomManager.getUserRoom(userId);
  if (room && room.phase === PHASES.DAY_DISCUSSION) {
    // Можно добавить логику чата между игроками
    // Но в текущей версии просто игнорируем
  }
}

/**
 * Обработка события блокировки
 */
async function handleBlocked(update) {
  const { user_id } = update;
  console.log(`User ${user_id} blocked the bot`);
  
  // Удаляем пользователя из комнаты, если он в ней
  roomManager.leaveRoom(user_id);
  userStates.delete(user_id);
  lastMessages.delete(user_id);
}

/**
 * Главная функция
 */
async function main() {
  console.log('Starting Toki Mafia Bot...');
  
  // Получаем информацию о боте
  const meResult = await api.getMe();
  
  if (!meResult.ok) {
    console.error('Failed to get bot info:', meResult.error);
    process.exit(1);
  }
  
  console.log(`Bot: @${meResult.data.username}`);
  
  // Устанавливаем команды
  await api.setCommands([
    { command: 'start', description: 'Главное меню' },
    { command: 'help', description: 'Правила игры' },
    { command: 'leave', description: 'Выйти из комнаты' }
  ]);
  
  console.log('Commands registered');
  
  // Обработчики обновлений
  const handlers = {
    message: handleMessage,
    callback: handleCallback,
    blocked: handleBlocked,
    unblocked: async (update) => {
      console.log(`User ${update.user_id} unblocked the bot`);
    }
  };
  
  // Запуск long polling
  const poller = new LongPoller(api, handlers);
  
  // Обработка завершения
  process.on('SIGINT', () => {
    console.log('\nStopping...');
    poller.stop();
    process.exit(0);
  });
  
  console.log('Bot is listening...');
  await poller.start();
}

main().catch(console.error);
