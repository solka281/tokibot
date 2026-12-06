/**
 * Toki Bot API Client
 * Клиент для взаимодействия с API Toki
 */

const API_BASE = 'https://toki.biz/api/bot/v1';

export class TokiAPI {
  constructor(token) {
    this.token = token;
    this.botInfo = null;
  }

  async request(method, path, body = null) {
    const url = `${API_BASE}${path}`;
    const options = {
      method,
      headers: {
        'Authorization': `Bearer ${this.token}`,
        'Content-Type': 'application/json'
      }
    };
    
    if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      options.body = JSON.stringify(body);
    }
    
    try {
      const response = await fetch(url, options);
      const data = await response.json();
      
      if (!response.ok) {
        return { ok: false, error: data.error || { code: 'unknown', message: 'Unknown error' } };
      }
      
      return { ok: true, data };
    } catch (error) {
      return { ok: false, error: { code: 'network', message: error.message } };
    }
  }

  // Информация о боте
  async getMe() {
    const result = await this.request('GET', '/me');
    if (result.ok) {
      this.botInfo = result.data;
    }
    return result;
  }

  // Получение обновлений
  async getUpdates(after = 0, limit = 100, timeout = 25) {
    return this.request('GET', `/updates?after=${after}&limit=${limit}&timeout=${timeout}`);
  }

  // Отправка сообщения
  async sendMessage(chatId, text, options = {}) {
    const body = {
      chat_id: chatId,
      client_id: options.clientId || `msg_${Date.now()}`,
      text,
      ...options
    };
    
    return this.request('POST', '/messages', body);
  }

  // Отправка сообщения с кнопками
  async sendMessageWithButtons(chatId, text, buttons, options = {}) {
    return this.sendMessage(chatId, text, { ...options, buttons });
  }

  // Редактирование сообщения
  async editMessage(messageId, text, options = {}) {
    return this.request('PATCH', `/messages/${messageId}`, { text, ...options });
  }

  // Удаление сообщения
  async deleteMessage(messageId) {
    return this.request('DELETE', `/messages/${messageId}`);
  }

  // Ответ на callback
  async answerCallback(updateId, text = '') {
    return this.request('POST', `/updates/${updateId}/answer`, { text });
  }

  // Установка команд
  async setCommands(commands) {
    return this.request('PUT', '/commands', { commands });
  }

  // Загрузка файла
  async uploadFile(filePath, kind, metadata = {}) {
    const fs = await import('fs');
    const FormData = (await import('form-data')).default;
    
    const form = new FormData();
    form.append('kind', kind);
    form.append('file', fs.createReadStream(filePath));
    
    if (metadata.title) form.append('title', metadata.title);
    if (metadata.performer) form.append('performer', metadata.performer);
    
    const url = `${API_BASE}/files`;
    
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${this.token}`,
          ...form.getHeaders()
        },
        body: form
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        return { ok: false, error: data.error };
      }
      
      return { ok: true, data };
    } catch (error) {
      return { ok: false, error: { code: 'network', message: error.message } };
    }
  }

  // Отправка файла
  async sendFile(chatId, fileId, text = '', options = {}) {
    return this.sendMessage(chatId, text, { ...options, file_id: fileId });
  }

  // Проверка подписки пользователя на канал
  async checkChatMember(userId, chatId) {
    // chatId может быть username канала (например, 'mafiainfo') или числовой ID
    return this.request('GET', `/chats/${chatId}/members/${userId}`);
  }
}

/**
 * Long Polling Manager
 */
export class LongPoller {
  constructor(api, handlers) {
    this.api = api;
    this.handlers = handlers;
    this.cursor = 0;
    this.running = false;
    this.processing = false;
  }

  async start() {
    this.running = true;
    console.log('Starting long polling...');
    
    while (this.running) {
      try {
        await this.poll();
      } catch (error) {
        console.error('Polling error:', error);
        await this.sleep(5000);
      }
    }
  }

  stop() {
    this.running = false;
  }

  async poll() {
    const result = await this.api.getUpdates(this.cursor);
    
    if (!result.ok) {
      console.error('Get updates error:', result.error);
      return;
    }
    
    const { updates, next_cursor } = result.data;
    
    if (updates && updates.length > 0) {
      for (const update of updates) {
        await this.handleUpdate(update);
      }
    }
    
    if (next_cursor) {
      this.cursor = next_cursor;
    }
  }

  async handleUpdate(update) {
    const handler = this.handlers[update.type];
    
    if (handler) {
      try {
        await handler(update);
      } catch (error) {
        console.error(`Handler error for ${update.type}:`, error);
      }
    } else {
      console.log(`No handler for update type: ${update.type}`);
    }
  }

  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  saveCursor() {
    return this.cursor;
  }

  loadCursor(cursor) {
    this.cursor = cursor;
  }
}

/**
 * Форматирование текста с entities
 */
export function formatText(text) {
  return { text };
}

/**
 * Создание кнопок для сообщений
 */
export const Buttons = {
  // Кнопка callback
  callback(text, data) {
    return { text, callback_data: data };
  },

  // Кнопка-ссылка
  url(text, link) {
    return { text, url: link };
  },

  // Кнопка веб-приложения
  webApp(text, startParam) {
    return { text, web_app: { start_param: startParam } };
  },

  // Создать ряд кнопок
  row(...buttons) {
    return buttons;
  },

  // Создать сетку кнопок
  grid(...rows) {
    return rows;
  }
};

/**
 * Helper для создания клавиатур
 */
export class Keyboard {
  constructor() {
    this.rows = [];
    this.currentRow = [];
  }

  addButton(button) {
    if (this.currentRow.length >= 4) {
      this.rows.push(this.currentRow);
      this.currentRow = [];
    }
    this.currentRow.push(button);
    return this;
  }

  callback(text, data) {
    return this.addButton(Buttons.callback(text, data));
  }

  url(text, link) {
    return this.addButton(Buttons.url(text, link));
  }

  newRow() {
    if (this.currentRow.length > 0) {
      this.rows.push(this.currentRow);
      this.currentRow = [];
    }
    return this;
  }

  build() {
    if (this.currentRow.length > 0) {
      this.rows.push(this.currentRow);
    }
    return this.rows;
  }
}
