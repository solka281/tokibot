/**
 * Игровой движок Мафии
 * Поддерживает классические механики игры с полным циклом
 */

// Роли в игре
export const ROLES = {
  MAFIA: 'mafia',
  DON: 'don',           // Глава мафии
  CITIZEN: 'citizen',   // Мирный житель
  DOCTOR: 'doctor',     // Врач
  SHERIFF: 'sheriff',   // Шериф / Комиссар
  HOOKER: 'hooker',     // Любовница (блокирует игрока)
};

// Фазы игры
export const PHASES = {
  WAITING: 'waiting',       // Ожидание игроков
  DAY_DISCUSSION: 'day_discussion',   // День - обсуждение
  DAY_VOTING: 'day_voting',           // День - голосование
  NIGHT: 'night',           // Ночь
  GAME_OVER: 'game_over',   // Игра окончена
};

// Ночные действия
export const NIGHT_ACTIONS = {
  MAFIA_KILL: 'mafia_kill',
  DOCTOR_HEAL: 'doctor_heal',
  SHERIFF_CHECK: 'sheriff_check',
  HOOKER_BLOCK: 'hooker_block',
  DON_CHECK: 'don_check',
};

// Результаты проверок
export const CHECK_RESULTS = {
  MAFIA: 'mafia',
  CITIZEN: 'citizen',
};

// Игровые сообщения на русском
export const MESSAGES = {
  RU: {
    // Роли
    [ROLES.MAFIA]: 'Мафия',
    [ROLES.DON]: 'Дон',
    [ROLES.CITIZEN]: 'Мирный житель',
    [ROLES.DOCTOR]: 'Доктор',
    [ROLES.SHERIFF]: 'Шериф',
    [ROLES.HOOKER]: 'Любовница',
    
    // Статусы
    ALIVE: 'жив',
    DEAD: 'мёртв',
    
    // Фазы
    [PHASES.WAITING]: 'Ожидание игроков',
    [PHASES.DAY_DISCUSSION]: 'День - Обсуждение',
    [PHASES.DAY_VOTING]: 'День - Голосование',
    [PHASES.NIGHT]: 'Ночь',
    [PHASES.GAME_OVER]: 'Игра окончена',
  }
};

/**
 * Класс игрока
 */
export class Player {
  constructor(userId, name, username) {
    this.userId = userId;
    this.name = name;
    this.username = username;
    this.role = null;
    this.isAlive = true;
    this.isBlocked = false;        // Заблокирован любовницей
    this.isHealed = false;         // Вылечен доктором
    this.isKilled = false;         // Убит мафией
    this.votedFor = null;          // За кого проголосовал
    this.votes = 0;                // Голосов против
    this.nightAction = null;       // Ночное действие
    this.checkedBySheriff = false; // Проверен шерифом
    this.checkedByDon = false;     // Проверен доном
  }

  reset() {
    this.role = null;
    this.isAlive = true;
    this.isBlocked = false;
    this.isHealed = false;
    this.isKilled = false;
    this.votedFor = null;
    this.votes = 0;
    this.nightAction = null;
    this.checkedBySheriff = false;
    this.checkedByDon = false;
  }
}

/**
 * Класс комнаты игры
 */
export class GameRoom {
  constructor(roomId, ownerId, ownerName, ownerUsername, isPrivate = false) {
    this.roomId = roomId;
    this.ownerId = ownerId;
    this.ownerName = ownerName;
    this.ownerUsername = ownerUsername;
    this.isPrivate = isPrivate;
    this.code = isPrivate ? this.generateCode() : null;
    
    this.players = new Map(); // userId -> Player
    
    // Состояние игры
    this.phase = PHASES.WAITING;
    this.day = 0;
    this.timer = null;
    this.lastKilled = null;
    this.lastSaved = null;
    this.sheriffChecks = new Map(); // userId -> результат
    this.donChecks = new Map();     // userId -> результат
    this.logs = [];                 // История игры
    
    // Настройки
    this.minPlayers = 4;  // Минимум для игры
    this.maxPlayers = 12;
    this.dayDuration = 120;    // секунды на обсуждение
    this.votingDuration = 60;  // секунды на голосование
    this.nightDuration = 60;   // секунды на ночь
    
    // Добавляем владельца как игрока ПОСЛЕ полной инициализации
    const owner = new Player(ownerId, ownerName, ownerUsername);
    this.players.set(ownerId, owner);
  }

  generateCode() {
    return Math.random().toString(36).substring(2, 8).toUpperCase();
  }

  addPlayer(userId, name, username) {
    if (this.players.size >= this.maxPlayers) {
      return { success: false, error: 'Комната заполнена' };
    }
    if (this.players.has(userId)) {
      return { success: false, error: 'Вы уже в комнате' };
    }
    if (this.phase !== PHASES.WAITING) {
      return { success: false, error: 'Игра уже началась' };
    }
    
    const player = new Player(userId, name, username);
    this.players.set(userId, player);
    return { success: true, player };
  }

  removePlayer(userId) {
    if (userId === this.ownerId && this.phase === PHASES.WAITING) {
      // Владелец выходит - комната закрывается
      this.players.clear();
      return { success: true, closed: true };
    }
    
    if (!this.players.has(userId)) {
      return { success: false, error: 'Вы не в комнате' };
    }
    
    this.players.delete(userId);
    return { success: true, closed: false };
  }

  canStart() {
    return this.players.size >= this.minPlayers && this.phase === PHASES.WAITING;
  }

  /**
   * Распределение ролей в зависимости от количества игроков
   */
  distributeRoles() {
    const players = Array.from(this.players.values());
    const n = players.length;
    
    // Определяем состав ролей
    const roles = this.getRoleDistribution(n);
    
    // Перемешиваем роли
    for (let i = roles.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [roles[i], roles[j]] = [roles[j], roles[i]];
    }
    
    // Раздаём роли
    players.forEach((player, i) => {
      player.role = roles[i];
    });
    
    this.addLog(`Роли распределены для ${n} игроков`);
  }

  /**
   * Распределение ролей по количеству игроков
   */
  getRoleDistribution(n) {
    // Базовое распределение для разных размеров
    // Формат: [mafia, don, doctor, sheriff, hooker, citizens]
    
    const distributions = {
      4:  [1, 0, 1, 1, 0, 1],   // 1 мафия, 1 доктор, 1 шериф, 1 житель
      5:  [1, 0, 1, 1, 0, 2],   // +1 житель
      6:  [1, 1, 1, 1, 0, 2],   // появляется дон
      7:  [1, 1, 1, 1, 1, 2],   // появляется любовница
      8:  [2, 1, 1, 1, 1, 2],   // +1 мафия
      9:  [2, 1, 1, 1, 1, 3],   // +1 житель
      10: [2, 1, 1, 1, 1, 4],   // +1 житель
      11: [3, 1, 1, 1, 1, 4],   // +1 мафия
      12: [3, 1, 1, 1, 1, 5],   // +1 житель
    };
    
    const dist = distributions[n] || distributions[12];
    
    const roles = [];
    const [mafia, don, doctor, sheriff, hooker, citizens] = dist;
    
    for (let i = 0; i < mafia; i++) roles.push(ROLES.MAFIA);
    if (don) roles.push(ROLES.DON);
    if (doctor) roles.push(ROLES.DOCTOR);
    if (sheriff) roles.push(ROLES.SHERIFF);
    if (hooker) roles.push(ROLES.HOOKER);
    for (let i = 0; i < citizens; i++) roles.push(ROLES.CITIZEN);
    
    return roles;
  }

  /**
   * Начало игры
   */
  startGame() {
    if (!this.canStart()) {
      return { success: false, error: 'Недостаточно игроков' };
    }
    
    this.distributeRoles();
    this.day = 1;
    this.phase = PHASES.DAY_DISCUSSION;
    this.addLog(`Игра началась! День ${this.day}`);
    
    return { 
      success: true, 
      phase: this.phase,
      day: this.day,
      players: this.getAlivePlayers()
    };
  }

  /**
   * Переход к голосованию
   */
  startVoting() {
    if (this.phase !== PHASES.DAY_DISCUSSION) {
      return { success: false, error: 'Сейчас не время для голосования' };
    }
    
    // Сброс голосов
    for (const player of this.players.values()) {
      player.votedFor = null;
      player.votes = 0;
    }
    
    this.phase = PHASES.DAY_VOTING;
    this.addLog('Началось голосование');
    
    return { success: true, phase: this.phase };
  }

  /**
   * Голосование за игрока
   */
  vote(voterId, targetId) {
    if (this.phase !== PHASES.DAY_VOTING) {
      return { success: false, error: 'Сейчас не время для голосования' };
    }
    
    const voter = this.players.get(voterId);
    const target = this.players.get(targetId);
    
    if (!voter || !target) {
      return { success: false, error: 'Игрок не найден' };
    }
    
    if (!voter.isAlive) {
      return { success: false, error: 'Мёртвые не голосуют' };
    }
    
    if (!target.isAlive) {
      return { success: false, error: 'Нельзя голосовать за мёртвого' };
    }
    
    // Отменяем предыдущий голос
    if (voter.votedFor) {
      const prevTarget = this.players.get(voter.votedFor);
      if (prevTarget) prevTarget.votes--;
    }
    
    voter.votedFor = targetId;
    target.votes++;
    
    this.addLog(`${voter.name} проголосовал за ${target.name}`);
    
    return { success: true, votes: target.votes };
  }

  /**
   * Завершение голосования
   */
  endVoting() {
    // Находим игрока с максимумом голосов
    const alivePlayers = this.getAlivePlayers();
    let maxVotes = 0;
    let executed = null;
    let tie = false;
    
    for (const player of alivePlayers) {
      if (player.votes > maxVotes) {
        maxVotes = player.votes;
        executed = player;
        tie = false;
      } else if (player.votes === maxVotes && maxVotes > 0) {
        tie = true;
      }
    }
    
    if (tie || !executed || maxVotes === 0) {
      this.addLog('Голосование не выявило жертву');
      return { success: true, executed: null, tie };
    }
    
    executed.isAlive = false;
    this.addLog(`${executed.name} был казнён городом. Роль: ${MESSAGES.RU[executed.role]}`);
    
    // Проверяем победу
    const winResult = this.checkWinCondition();
    if (winResult) {
      return { success: true, executed, gameOver: true, winner: winResult };
    }
    
    return { success: true, executed, gameOver: false };
  }

  /**
   * Начало ночи
   */
  startNight() {
    if (this.phase === PHASES.NIGHT) {
      return { success: false, error: 'Уже ночь' };
    }
    
    // Сброс ночных состояний
    for (const player of this.players.values()) {
      player.isBlocked = false;
      player.isHealed = false;
      player.isKilled = false;
      player.nightAction = null;
    }
    
    this.phase = PHASES.NIGHT;
    this.addLog(`Наступила ночь. День ${this.day}`);
    
    return { success: true, phase: this.phase };
  }

  /**
   * Ночное действие
   */
  nightAction(actorId, action, targetId) {
    if (this.phase !== PHASES.NIGHT) {
      return { success: false, error: 'Сейчас не ночь' };
    }
    
    const actor = this.players.get(actorId);
    const target = this.players.get(targetId);
    
    if (!actor || !target) {
      return { success: false, error: 'Игрок не найден' };
    }
    
    if (!actor.isAlive) {
      return { success: false, error: 'Вы мертвы' };
    }
    
    if (!target.isAlive) {
      return { success: false, error: 'Цель мертва' };
    }
    
    // Проверяем роль и действие
    switch (actor.role) {
      case ROLES.MAFIA:
      case ROLES.DON:
        if (action !== NIGHT_ACTIONS.MAFIA_KILL) {
          return { success: false, error: 'Мафия может только убивать' };
        }
        // Проверяем, не мафия ли цель
        if (target.role === ROLES.MAFIA || target.role === ROLES.DON) {
          return { success: false, error: 'Нельзя убить своего' };
        }
        break;
        
      case ROLES.DOCTOR:
        if (action !== NIGHT_ACTIONS.DOCTOR_HEAL) {
          return { success: false, error: 'Доктор может только лечить' };
        }
        break;
        
      case ROLES.SHERIFF:
        if (action !== NIGHT_ACTIONS.SHERIFF_CHECK) {
          return { success: false, error: 'Шериф может только проверять' };
        }
        break;
        
      case ROLES.HOOKER:
        if (action !== NIGHT_ACTIONS.HOOKER_BLOCK) {
          return { success: false, error: 'Любовница может только блокировать' };
        }
        break;
        
      default:
        return { success: false, error: 'У вас нет ночных действий' };
    }
    
    actor.nightAction = { action, targetId };
    this.addLog(`${actor.role} выполнил действие над ${target.name}`);
    
    return { success: true };
  }

  /**
   * Проверка Дона
   */
  donCheck(actorId, targetId) {
    const actor = this.players.get(actorId);
    const target = this.players.get(targetId);
    
    if (!actor || actor.role !== ROLES.DON) {
      return { success: false, error: 'Только Дон может проверять' };
    }
    
    if (!target) {
      return { success: false, error: 'Игрок не найден' };
    }
    
    const isSheriff = target.role === ROLES.SHERIFF;
    this.donChecks.set(targetId, isSheriff);
    
    return { success: true, isSheriff };
  }

  /**
   * Завершение ночи
   */
  endNight() {
    // Обрабатываем действия в порядке:
    // 1. Любовница блокирует
    // 2. Доктор лечит
    // 3. Мафия убивает
    
    let killed = null;
    let saved = null;
    let blocked = [];
    
    // Сначала обрабатываем блокировку
    for (const player of this.players.values()) {
      if (player.nightAction?.action === NIGHT_ACTIONS.HOOKER_BLOCK) {
        const target = this.players.get(player.nightAction.targetId);
        if (target && target.isAlive) {
          target.isBlocked = true;
          blocked.push(target);
          this.addLog(`${target.name} был заблокирован`);
        }
      }
    }
    
    // Обработка лечения
    for (const player of this.players.values()) {
      if (player.nightAction?.action === NIGHT_ACTIONS.DOCTOR_HEAL) {
        const target = this.players.get(player.nightAction.targetId);
        if (target && target.isAlive && !target.isBlocked) {
          target.isHealed = true;
        }
      }
    }
    
    // Обработка убийства
    for (const player of this.players.values()) {
      if (player.nightAction?.action === NIGHT_ACTIONS.MAFIA_KILL) {
        const target = this.players.get(player.nightAction.targetId);
        if (target && target.isAlive) {
          target.isKilled = true;
          if (target.isHealed) {
            saved = target;
            this.addLog(`${target.name} был спасён доктором`);
          } else {
            killed = target;
            target.isAlive = false;
            this.lastKilled = target;
            this.addLog(`${target.name} был убит мафией. Роль: ${MESSAGES.RU[target.role]}`);
          }
        }
        break; // Обрабатываем только одно убийство
      }
    }
    
    // Обработка проверки шерифа
    for (const player of this.players.values()) {
      if (player.nightAction?.action === NIGHT_ACTIONS.SHERIFF_CHECK) {
        const target = this.players.get(player.nightAction.targetId);
        if (target && target.isAlive) {
          const isMafia = target.role === ROLES.MAFIA || target.role === ROLES.DON;
          this.sheriffChecks.set(target.userId, isMafia ? CHECK_RESULTS.MAFIA : CHECK_RESULTS.CITIZEN);
          this.addLog(`Шериф проверил ${target.name}`);
        }
      }
    }
    
    // Переходим к новому дню
    this.day++;
    this.phase = PHASES.DAY_DISCUSSION;
    
    // Проверяем победу
    const winResult = this.checkWinCondition();
    if (winResult) {
      return { 
        success: true, 
        killed, 
        saved, 
        blocked, 
        gameOver: true, 
        winner: winResult,
        day: this.day
      };
    }
    
    return { 
      success: true, 
      killed, 
      saved, 
      blocked, 
      gameOver: false,
      day: this.day
    };
  }

  /**
   * Проверка условия победы
   */
  checkWinCondition() {
    const alive = this.getAlivePlayers();
    const mafia = alive.filter(p => p.role === ROLES.MAFIA || p.role === ROLES.DON);
    const citizens = alive.filter(p => p.role !== ROLES.MAFIA && p.role !== ROLES.DON);
    
    // Мафия победила
    if (mafia.length >= citizens.length) {
      return 'mafia';
    }
    
    // Город победил
    if (mafia.length === 0) {
      return 'citizens';
    }
    
    return null;
  }

  /**
   * Получить живых игроков
   */
  getAlivePlayers() {
    return Array.from(this.players.values()).filter(p => p.isAlive);
  }

  /**
   * Получить мёртвых игроков
   */
  getDeadPlayers() {
    return Array.from(this.players.values()).filter(p => !p.isAlive);
  }

  /**
   * Получить игроков мафии (для ночных действий)
   */
  getMafiaPlayers() {
    return this.getAlivePlayers().filter(p => p.role === ROLES.MAFIA || p.role === ROLES.DON);
  }

  /**
   * Получить информацию о комнате
   */
  getInfo() {
    return {
      id: this.roomId,
      owner: {
        id: this.ownerId,
        name: this.ownerName,
        username: this.ownerUsername
      },
      isPrivate: this.isPrivate,
      code: this.code,
      players: Array.from(this.players.values()).map(p => ({
        id: p.userId,
        name: p.name,
        username: p.username,
        isAlive: p.isAlive,
        isOwner: p.userId === this.ownerId
      })),
      phase: this.phase,
      day: this.day,
      canStart: this.canStart()
    };
  }

  /**
   * Добавить запись в лог
   */
  addLog(message) {
    this.logs.push({
      time: Date.now(),
      day: this.day,
      phase: this.phase,
      message
    });
  }

  /**
   * Получить роль игрока и相关信息
   */
  getPlayerRoleInfo(userId) {
    const player = this.players.get(userId);
    if (!player) return null;
    
    const info = {
      role: player.role,
      roleName: MESSAGES.RU[player.role],
      isAlive: player.isAlive,
      teammates: []
    };
    
    // Мафия знает друг друга
    if (player.role === ROLES.MAFIA || player.role === ROLES.DON) {
      info.teammates = this.getMafiaPlayers()
        .filter(p => p.userId !== userId)
        .map(p => ({ id: p.userId, name: p.name, role: p.role }));
    }
    
    // Результаты проверок шерифа
    if (player.role === ROLES.SHERIFF && this.sheriffChecks.size > 0) {
      info.checks = Array.from(this.sheriffChecks.entries()).map(([id, result]) => {
        const target = this.players.get(id);
        return {
          id,
          name: target?.name,
          result
        };
      });
    }
    
    return info;
  }
}

/**
 * Менеджер комнат
 */
export class RoomManager {
  constructor() {
    this.rooms = new Map(); // roomId -> GameRoom
    this.userRooms = new Map(); // userId -> roomId
    this.privateCodes = new Map(); // code -> roomId
  }

  createRoom(ownerId, ownerName, ownerUsername, isPrivate = false) {
    // Проверяем, не в другой ли комнате владелец
    if (this.userRooms.has(ownerId)) {
      return { success: false, error: 'Вы уже в другой комнате' };
    }
    
    const roomId = this.generateRoomId();
    const room = new GameRoom(roomId, ownerId, ownerName, ownerUsername, isPrivate);
    
    this.rooms.set(roomId, room);
    this.userRooms.set(ownerId, roomId);
    
    if (isPrivate && room.code) {
      this.privateCodes.set(room.code, roomId);
    }
    
    return { success: true, room };
  }

  joinRoom(userId, name, username, roomIdOrCode) {
    // Проверяем, не в другой ли комнате игрок
    if (this.userRooms.has(userId)) {
      return { success: false, error: 'Вы уже в комнате. Сначала выйдите из неё.' };
    }
    
    // Ищем комнату по ID или коду
    let room = this.rooms.get(roomIdOrCode);
    if (!room) {
      room = this.rooms.get(this.privateCodes.get(roomIdOrCode));
    }
    
    if (!room) {
      return { success: false, error: 'Комната не найдена' };
    }
    
    // Для приватной комнаты проверяем код
    if (room.isPrivate && room.code !== roomIdOrCode && roomIdOrCode !== room.roomId) {
      // Если введён неверный код
      if (!this.privateCodes.has(roomIdOrCode) || this.privateCodes.get(roomIdOrCode) !== room.roomId) {
        return { success: false, error: 'Неверный код комнаты' };
      }
    }
    
    const result = room.addPlayer(userId, name, username);
    if (result.success) {
      this.userRooms.set(userId, room.roomId);
    }
    
    return { ...result, room };
  }

  leaveRoom(userId) {
    const roomId = this.userRooms.get(userId);
    if (!roomId) {
      return { success: false, error: 'Вы не в комнате' };
    }
    
    const room = this.rooms.get(roomId);
    if (!room) {
      this.userRooms.delete(userId);
      return { success: false, error: 'Комната не найдена' };
    }
    
    const result = room.removePlayer(userId);
    this.userRooms.delete(userId);
    
    if (result.closed || room.players.size === 0) {
      this.rooms.delete(roomId);
      if (room.code) {
        this.privateCodes.delete(room.code);
      }
      // Удаляем всех из userRooms
      for (const [uid, rid] of this.userRooms.entries()) {
        if (rid === roomId) {
          this.userRooms.delete(uid);
        }
      }
    }
    
    return { ...result, roomId };
  }

  kickPlayer(kickerId, targetId) {
    const roomId = this.userRooms.get(kickerId);
    if (!roomId) {
      return { success: false, error: 'Вы не в комнате' };
    }
    
    const room = this.rooms.get(roomId);
    if (!room) {
      return { success: false, error: 'Комната не найдена' };
    }
    
    if (room.ownerId !== kickerId) {
      return { success: false, error: 'Только владелец может кикать' };
    }
    
    if (kickerId === targetId) {
      return { success: false, error: 'Нельзя кикнуть себя' };
    }
    
    const target = room.players.get(targetId);
    if (!target) {
      return { success: false, error: 'Игрок не найден' };
    }
    
    const result = room.removePlayer(targetId);
    if (result.success) {
      this.userRooms.delete(targetId);
    }
    
    return { success: true, kickedName: target.name };
  }

  getRoom(roomId) {
    return this.rooms.get(roomId);
  }

  getUserRoom(userId) {
    const roomId = this.userRooms.get(userId);
    return roomId ? this.rooms.get(roomId) : null;
  }

  getPublicRooms() {
    return Array.from(this.rooms.values())
      .filter(r => !r.isPrivate && r.phase === PHASES.WAITING)
      .map(r => r.getInfo());
  }

  generateRoomId() {
    return 'room_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8);
  }
}

// Экспортируем синглтон менеджера
export const roomManager = new RoomManager();
