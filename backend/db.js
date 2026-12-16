const fs = require('fs');
const path = require('path');
const { INITIAL_MENU_ITEMS, INITIAL_REVIEWS, INITIAL_SETTINGS } = require('./seed');
const { createMongoStore } = require('./mongo-store');

const VALID_ORDER_STATUSES = ['Pending', 'Confirmed', 'Baking', 'Ready', 'Completed', 'Cancelled'];

function resolveDataDir(customDir) {
  if (customDir) {
    fs.mkdirSync(customDir, { recursive: true });
    return customDir;
  }
  const localDir = path.join(__dirname, '..', 'data');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    const probe = path.join(localDir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return localDir;
  } catch {
    const tmpDir = '/tmp/daily-crust-data';
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

async function createStore(options = {}) {
  const mongoUri = options.mongoUri !== undefined ? options.mongoUri : process.env.MONGODB_URI;
  const mongoDbName = options.mongoDbName || process.env.MONGODB_DB_NAME || 'daily_crust_bakery';

  if (mongoUri && mongoUri.trim() && !options.inMemory) {
    return createMongoStore(mongoUri.trim(), mongoDbName);
  }

  const dataDir = options.inMemory ? null : resolveDataDir(options.dataDir);
  let sqliteMod = null;
  try {
    sqliteMod = require('node:sqlite');
  } catch {
    sqliteMod = null;
  }

  if (sqliteMod && typeof sqliteMod.DatabaseSync === 'function') {
    return createSqliteStore(sqliteMod.DatabaseSync, dataDir, options.inMemory);
  }
  return createJsonStore(dataDir, options.inMemory);
}

function createSqliteStore(DatabaseSync, dataDir, inMemory) {
  const dbPath = inMemory ? ':memory:' : path.join(dataDir, 'bakery.db');
  const db = new DatabaseSync(dbPath);

  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      price INTEGER NOT NULL,
      unit_info TEXT DEFAULT '',
      tag TEXT DEFAULT 'Artisan',
      description TEXT NOT NULL,
      image_url TEXT NOT NULL,
      in_stock INTEGER DEFAULT 1,
      stock_count INTEGER DEFAULT 20,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_code TEXT UNIQUE NOT NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      customer_email TEXT DEFAULT '',
      inquiry_type TEXT NOT NULL,
      reserve_date TEXT NOT NULL,
      items_json TEXT DEFAULT '[]',
      total_amount INTEGER DEFAULT 0,
      notes TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reviews (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_name TEXT NOT NULL,
      role TEXT DEFAULT 'Verified Customer',
      rating INTEGER NOT NULL,
      comment TEXT NOT NULL,
      avatar_url TEXT NOT NULL,
      owner_reply TEXT DEFAULT '',
      replied_at TEXT DEFAULT '',
      is_featured INTEGER DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      subscribed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS store_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      announcement_text TEXT NOT NULL,
      announcement_enabled INTEGER DEFAULT 1,
      accepting_orders INTEGER DEFAULT 1,
      daily_special_note TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );
  `);

  // Safe schema migration for existing SQLite databases
  const safeAlter = (sql) => {
    try {
      db.exec(sql);
    } catch {
      // Column already exists
    }
  };
  safeAlter("ALTER TABLE reviews ADD COLUMN owner_reply TEXT DEFAULT ''");
  safeAlter("ALTER TABLE reviews ADD COLUMN replied_at TEXT DEFAULT ''");
  safeAlter('ALTER TABLE reviews ADD COLUMN is_featured INTEGER DEFAULT 0');

  const menuCount = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;
  if (menuCount === 0) {
    const insertMenu = db.prepare(`
      INSERT INTO menu_items (name, category, price, unit_info, tag, description, image_url, in_stock, stock_count, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    for (const item of INITIAL_MENU_ITEMS) {
      insertMenu.run(
        item.name,
        item.category,
        item.price,
        item.unit_info,
        item.tag,
        item.description,
        item.image_url,
        item.in_stock,
        item.stock_count,
        now
      );
    }
  }

  const reviewCount = db.prepare('SELECT COUNT(*) AS count FROM reviews').get().count;
  if (reviewCount === 0) {
    const insertReview = db.prepare(`
      INSERT INTO reviews (customer_name, role, rating, comment, avatar_url, owner_reply, replied_at, is_featured, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const now = new Date().toISOString();
    for (const rev of INITIAL_REVIEWS) {
      insertReview.run(
        rev.customer_name,
        rev.role,
        rev.rating,
        rev.comment,
        rev.avatar_url,
        rev.owner_reply || '',
        rev.replied_at || '',
        rev.is_featured ? 1 : 0,
        now
      );
    }
  }

  const settingsRow = db.prepare('SELECT * FROM store_settings WHERE id = 1').get();
  if (!settingsRow) {
    db.prepare(`
      INSERT INTO store_settings (id, announcement_text, announcement_enabled, accepting_orders, daily_special_note, updated_at)
      VALUES (1, ?, ?, ?, ?, ?)
    `).run(
      INITIAL_SETTINGS.announcement_text,
      INITIAL_SETTINGS.announcement_enabled,
      INITIAL_SETTINGS.accepting_orders,
      INITIAL_SETTINGS.daily_special_note,
      INITIAL_SETTINGS.updated_at
    );
  }

  const normalizeRow = (row) => (row ? { ...row } : null);
  const normalizeOrder = (row) => {
    if (!row) return null;
    const obj = { ...row };
    try {
      obj.items = JSON.parse(obj.items_json || '[]');
    } catch {
      obj.items = [];
    }
    delete obj.items_json;
    return obj;
  };

  return {
    engine: 'sqlite',

    async listMenu({ category, search } = {}) {
      let sql = 'SELECT * FROM menu_items WHERE 1=1';
      const params = [];
      if (category && category !== 'all') {
        sql += ' AND category = ?';
        params.push(category);
      }
      if (search) {
        sql += ' AND (LOWER(name) LIKE ? OR LOWER(description) LIKE ?)';
        const term = `%${search.toLowerCase()}%`;
        params.push(term, term);
      }
      sql += ' ORDER BY id ASC';
      return db.prepare(sql).all(...params).map(normalizeRow);
    },

    async getMenuItemById(id) {
      return normalizeRow(db.prepare('SELECT * FROM menu_items WHERE id = ?').get(Number(id)));
    },

    async createMenuItem(data) {
      const now = new Date().toISOString();
      const res = db.prepare(`
        INSERT INTO menu_items (name, category, price, unit_info, tag, description, image_url, in_stock, stock_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        data.name,
        data.category,
        Number(data.price),
        data.unit_info || '',
        data.tag || 'Fresh Bake',
        data.description,
        data.image_url,
        data.in_stock ? 1 : 0,
        Number(data.stock_count ?? 15),
        now
      );
      return this.getMenuItemById(res.lastInsertRowid);
    },

    async updateMenuItem(id, updates) {
      const existing = await this.getMenuItemById(id);
      if (!existing) return null;
      const merged = {
        name: updates.name ?? existing.name,
        category: updates.category ?? existing.category,
        price: updates.price !== undefined ? Number(updates.price) : existing.price,
        unit_info: updates.unit_info ?? existing.unit_info,
        tag: updates.tag ?? existing.tag,
        description: updates.description ?? existing.description,
        image_url: updates.image_url ?? existing.image_url,
        in_stock: updates.in_stock !== undefined ? (updates.in_stock ? 1 : 0) : existing.in_stock,
        stock_count: updates.stock_count !== undefined ? Number(updates.stock_count) : existing.stock_count
      };
      db.prepare(`
        UPDATE menu_items
        SET name = ?, category = ?, price = ?, unit_info = ?, tag = ?, description = ?, image_url = ?, in_stock = ?, stock_count = ?
        WHERE id = ?
      `).run(
        merged.name,
        merged.category,
        merged.price,
        merged.unit_info,
        merged.tag,
        merged.description,
        merged.image_url,
        merged.in_stock,
        merged.stock_count,
        Number(id)
      );
      return this.getMenuItemById(id);
    },

    async deleteMenuItem(id) {
      const res = db.prepare('DELETE FROM menu_items WHERE id = ?').run(Number(id));
      return res.changes > 0;
    },

    async createOrder(data) {
      const now = new Date().toISOString();
      const res = db.prepare(`
        INSERT INTO orders (order_code, customer_name, customer_phone, customer_email, inquiry_type, reserve_date, items_json, total_amount, notes, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)
      `).run(
        data.order_code,
        data.customer_name,
        data.customer_phone,
        data.customer_email || '',
        data.inquiry_type,
        data.reserve_date,
        JSON.stringify(data.items || []),
        Number(data.total_amount || 0),
        data.notes || '',
        now,
        now
      );
      return this.getOrderById(res.lastInsertRowid);
    },

    async getOrderById(id) {
      return normalizeOrder(db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(id)));
    },

    async listOrders({ status } = {}) {
      let sql = 'SELECT * FROM orders';
      const params = [];
      if (status && status !== 'All') {
        sql += ' WHERE status = ?';
        params.push(status);
      }
      sql += ' ORDER BY id DESC';
      return db.prepare(sql).all(...params).map(normalizeOrder);
    },

    async findOrders({ code, phone } = {}) {
      if (code) {
        const row = db.prepare('SELECT * FROM orders WHERE UPPER(order_code) = UPPER(?)').get(code.trim());
        return row ? [normalizeOrder(row)] : [];
      }
      if (phone) {
        const clean = phone.replace(/\D/g, '').slice(-10);
        if (!clean) return [];
        const rows = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
        return rows
          .map(normalizeOrder)
          .filter((o) => o.customer_phone.replace(/\D/g, '').endsWith(clean))
          .slice(0, 10);
      }
      return [];
    },

    async updateOrderStatus(id, status) {
      const existing = await this.getOrderById(id);
      if (!existing) return null;
      const now = new Date().toISOString();
      db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(status, now, Number(id));
      return this.getOrderById(id);
    },

    async deleteOrder(id) {
      const res = db.prepare('DELETE FROM orders WHERE id = ?').run(Number(id));
      return res.changes > 0;
    },

    async listReviews() {
      return db.prepare('SELECT * FROM reviews ORDER BY is_featured DESC, id DESC').all().map(normalizeRow);
    },

    async createReview(data) {
      const now = new Date().toISOString();
      const res = db.prepare(`
        INSERT INTO reviews (customer_name, role, rating, comment, avatar_url, owner_reply, replied_at, is_featured, created_at)
        VALUES (?, ?, ?, ?, ?, '', '', 0, ?)
      `).run(
        data.customer_name,
        data.role || 'Verified Customer',
        Number(data.rating),
        data.comment,
        data.avatar_url,
        now
      );
      return normalizeRow(db.prepare('SELECT * FROM reviews WHERE id = ?').get(res.lastInsertRowid));
    },

    async updateReview(id, updates) {
      const existing = normalizeRow(db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(id)));
      if (!existing) return null;
      const owner_reply =
        updates.owner_reply !== undefined ? String(updates.owner_reply).trim() : existing.owner_reply || '';
      const replied_at =
        updates.owner_reply !== undefined ? (owner_reply ? new Date().toISOString() : '') : existing.replied_at || '';
      const is_featured = updates.is_featured !== undefined ? (updates.is_featured ? 1 : 0) : existing.is_featured || 0;
      db.prepare('UPDATE reviews SET owner_reply = ?, replied_at = ?, is_featured = ? WHERE id = ?').run(
        owner_reply,
        replied_at,
        is_featured,
        Number(id)
      );
      return normalizeRow(db.prepare('SELECT * FROM reviews WHERE id = ?').get(Number(id)));
    },

    async deleteReview(id) {
      const res = db.prepare('DELETE FROM reviews WHERE id = ?').run(Number(id));
      return res.changes > 0;
    },

    async subscribeNewsletter(email) {
      const now = new Date().toISOString();
      const existing = db.prepare('SELECT * FROM newsletter_subscribers WHERE LOWER(email) = LOWER(?)').get(email);
      if (existing) {
        return { alreadySubscribed: true, subscriber: normalizeRow(existing) };
      }
      const res = db.prepare('INSERT INTO newsletter_subscribers (email, subscribed_at) VALUES (?, ?)').run(email.toLowerCase(), now);
      return {
        alreadySubscribed: false,
        subscriber: normalizeRow(db.prepare('SELECT * FROM newsletter_subscribers WHERE id = ?').get(res.lastInsertRowid))
      };
    },

    async listSubscribers() {
      return db.prepare('SELECT * FROM newsletter_subscribers ORDER BY id DESC').all().map(normalizeRow);
    },

    async getSettings() {
      const row = db.prepare('SELECT * FROM store_settings WHERE id = 1').get();
      return row ? normalizeRow(row) : { ...INITIAL_SETTINGS };
    },

    async updateSettings(updates) {
      const current = await this.getSettings();
      const next = {
        announcement_text:
          updates.announcement_text !== undefined ? String(updates.announcement_text).trim() : current.announcement_text,
        announcement_enabled:
          updates.announcement_enabled !== undefined ? (updates.announcement_enabled ? 1 : 0) : current.announcement_enabled,
        accepting_orders:
          updates.accepting_orders !== undefined ? (updates.accepting_orders ? 1 : 0) : current.accepting_orders,
        daily_special_note:
          updates.daily_special_note !== undefined ? String(updates.daily_special_note).trim() : current.daily_special_note,
        updated_at: new Date().toISOString()
      };
      db.prepare(`
        UPDATE store_settings
        SET announcement_text = ?, announcement_enabled = ?, accepting_orders = ?, daily_special_note = ?, updated_at = ?
        WHERE id = 1
      `).run(
        next.announcement_text,
        next.announcement_enabled,
        next.accepting_orders,
        next.daily_special_note,
        next.updated_at
      );
      return this.getSettings();
    },

    async getStats() {
      const orders = await this.listOrders();
      const menu = await this.listMenu();
      const reviews = await this.listReviews();
      const totalRevenue = orders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
      const pendingOrders = orders.filter((o) => ['Pending', 'Confirmed', 'Baking'].includes(o.status)).length;
      const subscriberCount = db.prepare('SELECT COUNT(*) AS c FROM newsletter_subscribers').get().c;
      return {
        totalOrders: orders.length,
        pendingOrders,
        totalRevenue,
        menuCount: menu.length,
        inStockCount: menu.filter((m) => m.in_stock).length,
        reviewCount: reviews.length,
        subscriberCount
      };
    },

    async close() {
      db.close();
    }
  };
}

function createJsonStore(dataDir, inMemory) {
  const filePath = inMemory ? null : path.join(dataDir, 'bakery.json');
  const now = new Date().toISOString();

  let state = {
    nextIds: { menu: 1, orders: 1, reviews: 1, subscribers: 1 },
    menu_items: [],
    orders: [],
    reviews: [],
    newsletter_subscribers: [],
    store_settings: { ...INITIAL_SETTINGS }
  };

  if (filePath && fs.existsSync(filePath)) {
    try {
      state = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      // Keep default state
    }
  }

  if (state.menu_items.length === 0) {
    state.menu_items = INITIAL_MENU_ITEMS.map((item) => ({
      id: state.nextIds.menu++,
      ...item,
      created_at: now
    }));
  }

  if (state.reviews.length === 0) {
    state.reviews = INITIAL_REVIEWS.map((rev) => ({
      id: state.nextIds.reviews++,
      owner_reply: '',
      replied_at: '',
      is_featured: 0,
      ...rev,
      created_at: now
    }));
  }

  if (!state.store_settings) {
    state.store_settings = { ...INITIAL_SETTINGS };
  }

  const persist = () => {
    if (filePath) {
      fs.writeFileSync(filePath, JSON.stringify(state, null, 2));
    }
  };
  persist();

  return {
    engine: 'json',

    async listMenu({ category, search } = {}) {
      return state.menu_items.filter((m) => {
        if (category && category !== 'all' && m.category !== category) return false;
        if (search) {
          const q = search.toLowerCase();
          if (!m.name.toLowerCase().includes(q) && !m.description.toLowerCase().includes(q)) return false;
        }
        return true;
      });
    },

    async getMenuItemById(id) {
      return state.menu_items.find((m) => m.id === Number(id)) || null;
    },

    async createMenuItem(data) {
      const item = {
        id: state.nextIds.menu++,
        name: data.name,
        category: data.category,
        price: Number(data.price),
        unit_info: data.unit_info || '',
        tag: data.tag || 'Fresh Bake',
        description: data.description,
        image_url: data.image_url,
        in_stock: data.in_stock ? 1 : 0,
        stock_count: Number(data.stock_count ?? 15),
        created_at: new Date().toISOString()
      };
      state.menu_items.push(item);
      persist();
      return item;
    },

    async updateMenuItem(id, updates) {
      const idx = state.menu_items.findIndex((m) => m.id === Number(id));
      if (idx === -1) return null;
      const existing = state.menu_items[idx];
      state.menu_items[idx] = {
        ...existing,
        ...updates,
        price: updates.price !== undefined ? Number(updates.price) : existing.price,
        in_stock: updates.in_stock !== undefined ? (updates.in_stock ? 1 : 0) : existing.in_stock,
        stock_count: updates.stock_count !== undefined ? Number(updates.stock_count) : existing.stock_count
      };
      persist();
      return state.menu_items[idx];
    },

    async deleteMenuItem(id) {
      const before = state.menu_items.length;
      state.menu_items = state.menu_items.filter((m) => m.id !== Number(id));
      persist();
      return state.menu_items.length < before;
    },

    async createOrder(data) {
      const timestamp = new Date().toISOString();
      const order = {
        id: state.nextIds.orders++,
        order_code: data.order_code,
        customer_name: data.customer_name,
        customer_phone: data.customer_phone,
        customer_email: data.customer_email || '',
        inquiry_type: data.inquiry_type,
        reserve_date: data.reserve_date,
        items: data.items || [],
        total_amount: Number(data.total_amount || 0),
        notes: data.notes || '',
        status: 'Pending',
        created_at: timestamp,
        updated_at: timestamp
      };
      state.orders.unshift(order);
      persist();
      return order;
    },

    async getOrderById(id) {
      return state.orders.find((o) => o.id === Number(id)) || null;
    },

    async listOrders({ status } = {}) {
      if (status && status !== 'All') {
        return state.orders.filter((o) => o.status === status);
      }
      return [...state.orders];
    },

    async findOrders({ code, phone } = {}) {
      if (code) {
        const target = code.trim().toUpperCase();
        return state.orders.filter((o) => o.order_code.toUpperCase() === target);
      }
      if (phone) {
        const clean = phone.replace(/\D/g, '').slice(-10);
        if (!clean) return [];
        return state.orders.filter((o) => o.customer_phone.replace(/\D/g, '').endsWith(clean));
      }
      return [];
    },

    async updateOrderStatus(id, status) {
      const order = await this.getOrderById(id);
      if (!order) return null;
      order.status = status;
      order.updated_at = new Date().toISOString();
      persist();
      return order;
    },

    async deleteOrder(id) {
      const before = state.orders.length;
      state.orders = state.orders.filter((o) => o.id !== Number(id));
      persist();
      return state.orders.length < before;
    },

    async listReviews() {
      return [...state.reviews].sort((a, b) => (b.is_featured || 0) - (a.is_featured || 0) || b.id - a.id);
    },

    async createReview(data) {
      const review = {
        id: state.nextIds.reviews++,
        customer_name: data.customer_name,
        role: data.role || 'Verified Customer',
        rating: Number(data.rating),
        comment: data.comment,
        avatar_url: data.avatar_url,
        owner_reply: '',
        replied_at: '',
        is_featured: 0,
        created_at: new Date().toISOString()
      };
      state.reviews.unshift(review);
      persist();
      return review;
    },

    async updateReview(id, updates) {
      const idx = state.reviews.findIndex((r) => r.id === Number(id));
      if (idx === -1) return null;
      const existing = state.reviews[idx];
      const owner_reply =
        updates.owner_reply !== undefined ? String(updates.owner_reply).trim() : existing.owner_reply || '';
      const replied_at =
        updates.owner_reply !== undefined ? (owner_reply ? new Date().toISOString() : '') : existing.replied_at || '';
      const is_featured = updates.is_featured !== undefined ? (updates.is_featured ? 1 : 0) : existing.is_featured || 0;
      state.reviews[idx] = { ...existing, owner_reply, replied_at, is_featured };
      persist();
      return state.reviews[idx];
    },

    async deleteReview(id) {
      const before = state.reviews.length;
      state.reviews = state.reviews.filter((r) => r.id !== Number(id));
      persist();
      return state.reviews.length < before;
    },

    async subscribeNewsletter(email) {
      const existing = state.newsletter_subscribers.find((s) => s.email.toLowerCase() === email.toLowerCase());
      if (existing) return { alreadySubscribed: true, subscriber: existing };
      const sub = {
        id: state.nextIds.subscribers++,
        email: email.toLowerCase(),
        subscribed_at: new Date().toISOString()
      };
      state.newsletter_subscribers.push(sub);
      persist();
      return { alreadySubscribed: false, subscriber: sub };
    },

    async listSubscribers() {
      return [...state.newsletter_subscribers].sort((a, b) => b.id - a.id);
    },

    async getSettings() {
      return { ...state.store_settings };
    },

    async updateSettings(updates) {
      const current = state.store_settings;
      state.store_settings = {
        announcement_text:
          updates.announcement_text !== undefined ? String(updates.announcement_text).trim() : current.announcement_text,
        announcement_enabled:
          updates.announcement_enabled !== undefined ? (updates.announcement_enabled ? 1 : 0) : current.announcement_enabled,
        accepting_orders:
          updates.accepting_orders !== undefined ? (updates.accepting_orders ? 1 : 0) : current.accepting_orders,
        daily_special_note:
          updates.daily_special_note !== undefined ? String(updates.daily_special_note).trim() : current.daily_special_note,
        updated_at: new Date().toISOString()
      };
      persist();
      return state.store_settings;
    },

    async getStats() {
      const totalRevenue = state.orders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
      const pendingOrders = state.orders.filter((o) => ['Pending', 'Confirmed', 'Baking'].includes(o.status)).length;
      return {
        totalOrders: state.orders.length,
        pendingOrders,
        totalRevenue,
        menuCount: state.menu_items.length,
        inStockCount: state.menu_items.filter((m) => m.in_stock).length,
        reviewCount: state.reviews.length,
        subscriberCount: state.newsletter_subscribers.length
      };
    },

    async close() {}
  };
}

module.exports = {
  createStore,
  VALID_ORDER_STATUSES
};
