const { MongoClient } = require('mongodb');
const { INITIAL_MENU_ITEMS, INITIAL_REVIEWS, INITIAL_SETTINGS } = require('./seed');

/**
 * Creates a MongoDB-backed data store matching the application's store contract.
 */
async function createMongoStore(mongoUri, dbName = 'daily_crust_bakery') {
  const client = new MongoClient(mongoUri, {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 10
  });
  await client.connect();

  const db = client.db(dbName);
  const menuCol = db.collection('menu_items');
  const ordersCol = db.collection('orders');
  const reviewsCol = db.collection('reviews');
  const subsCol = db.collection('newsletter_subscribers');
  const settingsCol = db.collection('store_settings');
  const countersCol = db.collection('counters');

  await Promise.all([
    menuCol.createIndex({ id: 1 }, { unique: true }),
    ordersCol.createIndex({ id: 1 }, { unique: true }),
    ordersCol.createIndex({ order_code: 1 }, { unique: true }),
    reviewsCol.createIndex({ id: 1 }, { unique: true }),
    subsCol.createIndex({ email: 1 }, { unique: true })
  ]);

  async function nextSequence(seqName, colForMax) {
    const existingCounter = await countersCol.findOne({ _id: seqName });
    if (!existingCounter && colForMax) {
      const topDoc = await colForMax.find({}, { projection: { id: 1 } }).sort({ id: -1 }).limit(1).toArray();
      const maxId = topDoc[0] && typeof topDoc[0].id === 'number' ? topDoc[0].id : 0;
      if (maxId > 0) {
        await countersCol.updateOne({ _id: seqName }, { $setOnInsert: { seq: maxId } }, { upsert: true });
      }
    }
    const res = await countersCol.findOneAndUpdate(
      { _id: seqName },
      { $inc: { seq: 1 } },
      { upsert: true, returnDocument: 'after' }
    );
    return res && typeof res.seq === 'number' ? res.seq : 1;
  }

  function stripMongoId(doc) {
    if (!doc) return null;
    const { _id, ...rest } = doc;
    return rest;
  }

  if ((await menuCol.countDocuments()) === 0) {
    const now = new Date().toISOString();
    const docs = [];
    for (const item of INITIAL_MENU_ITEMS) {
      const id = await nextSequence('menu_items', menuCol);
      docs.push({ id, ...item, created_at: now });
    }
    if (docs.length > 0) await menuCol.insertMany(docs);
  }

  if ((await reviewsCol.countDocuments()) === 0) {
    const now = new Date().toISOString();
    const docs = [];
    for (const rev of INITIAL_REVIEWS) {
      const id = await nextSequence('reviews', reviewsCol);
      docs.push({
        id,
        owner_reply: '',
        replied_at: '',
        is_featured: 0,
        ...rev,
        created_at: now
      });
    }
    if (docs.length > 0) await reviewsCol.insertMany(docs);
  }

  if ((await settingsCol.countDocuments({ _id: 'default' })) === 0) {
    await settingsCol.insertOne({ _id: 'default', ...INITIAL_SETTINGS });
  }

  return {
    engine: 'mongodb',

    async listMenu({ category, search } = {}) {
      const query = {};
      if (category && category !== 'all') {
        query.category = category;
      }
      if (search) {
        const safe = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        query.$or = [
          { name: { $regex: safe, $options: 'i' } },
          { description: { $regex: safe, $options: 'i' } }
        ];
      }
      const rows = await menuCol.find(query).sort({ id: 1 }).toArray();
      return rows.map(stripMongoId);
    },

    async getMenuItemById(id) {
      return stripMongoId(await menuCol.findOne({ id: Number(id) }));
    },

    async createMenuItem(data) {
      const id = await nextSequence('menu_items', menuCol);
      const doc = {
        id,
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
      await menuCol.insertOne({ ...doc });
      return doc;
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
      await menuCol.updateOne({ id: Number(id) }, { $set: merged });
      return this.getMenuItemById(id);
    },

    async deleteMenuItem(id) {
      const res = await menuCol.deleteOne({ id: Number(id) });
      return res.deletedCount > 0;
    },

    async createOrder(data) {
      const id = await nextSequence('orders', ordersCol);
      const now = new Date().toISOString();
      const doc = {
        id,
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
        created_at: now,
        updated_at: now
      };
      await ordersCol.insertOne({ ...doc });
      return doc;
    },

    async getOrderById(id) {
      return stripMongoId(await ordersCol.findOne({ id: Number(id) }));
    },

    async listOrders({ status } = {}) {
      const query = status && status !== 'All' ? { status } : {};
      const rows = await ordersCol.find(query).sort({ id: -1 }).toArray();
      return rows.map(stripMongoId);
    },

    async findOrders({ code, phone } = {}) {
      if (code) {
        const row = await ordersCol.findOne({
          order_code: { $regex: `^${code.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }
        });
        return row ? [stripMongoId(row)] : [];
      }
      if (phone) {
        const clean = phone.replace(/\D/g, '').slice(-10);
        if (!clean) return [];
        const rows = await ordersCol.find({}).sort({ id: -1 }).toArray();
        return rows
          .map(stripMongoId)
          .filter((o) => String(o.customer_phone || '').replace(/\D/g, '').endsWith(clean))
          .slice(0, 10);
      }
      return [];
    },

    async updateOrderStatus(id, status) {
      const now = new Date().toISOString();
      const res = await ordersCol.findOneAndUpdate(
        { id: Number(id) },
        { $set: { status, updated_at: now } },
        { returnDocument: 'after' }
      );
      return stripMongoId(res);
    },

    async deleteOrder(id) {
      const res = await ordersCol.deleteOne({ id: Number(id) });
      return res.deletedCount > 0;
    },

    async listReviews() {
      const rows = await reviewsCol.find({}).sort({ is_featured: -1, id: -1 }).toArray();
      return rows.map((r) => ({
        owner_reply: '',
        replied_at: '',
        is_featured: 0,
        ...stripMongoId(r)
      }));
    },

    async createReview(data) {
      const id = await nextSequence('reviews', reviewsCol);
      const doc = {
        id,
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
      await reviewsCol.insertOne({ ...doc });
      return doc;
    },

    async updateReview(id, updates) {
      const existing = stripMongoId(await reviewsCol.findOne({ id: Number(id) }));
      if (!existing) return null;
      const next = {};
      if (updates.owner_reply !== undefined) {
        next.owner_reply = String(updates.owner_reply).trim();
        next.replied_at = next.owner_reply ? new Date().toISOString() : '';
      }
      if (updates.is_featured !== undefined) {
        next.is_featured = updates.is_featured ? 1 : 0;
      }
      await reviewsCol.updateOne({ id: Number(id) }, { $set: next });
      return stripMongoId(await reviewsCol.findOne({ id: Number(id) }));
    },

    async deleteReview(id) {
      const res = await reviewsCol.deleteOne({ id: Number(id) });
      return res.deletedCount > 0;
    },

    async subscribeNewsletter(email) {
      const normalized = email.toLowerCase();
      const existing = await subsCol.findOne({ email: normalized });
      if (existing) {
        return { alreadySubscribed: true, subscriber: stripMongoId(existing) };
      }
      const id = await nextSequence('newsletter_subscribers', subsCol);
      const doc = {
        id,
        email: normalized,
        subscribed_at: new Date().toISOString()
      };
      await subsCol.insertOne({ ...doc });
      return { alreadySubscribed: false, subscriber: doc };
    },

    async listSubscribers() {
      const rows = await subsCol.find({}).sort({ id: -1 }).toArray();
      return rows.map(stripMongoId);
    },

    async getSettings() {
      const doc = await settingsCol.findOne({ _id: 'default' });
      return doc ? stripMongoId(doc) : { ...INITIAL_SETTINGS };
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
      await settingsCol.updateOne({ _id: 'default' }, { $set: next }, { upsert: true });
      return next;
    },

    async getStats() {
      const [orders, menu, reviewCount, subscriberCount] = await Promise.all([
        ordersCol.find({}, { projection: { status: 1, total_amount: 1 } }).toArray(),
        menuCol.find({}, { projection: { in_stock: 1 } }).toArray(),
        reviewsCol.countDocuments(),
        subsCol.countDocuments()
      ]);
      const totalRevenue = orders
        .filter((o) => o.status !== 'Cancelled')
        .reduce((sum, o) => sum + (Number(o.total_amount) || 0), 0);
      const pendingOrders = orders.filter((o) => ['Pending', 'Confirmed', 'Baking'].includes(o.status)).length;
      return {
        totalOrders: orders.length,
        pendingOrders,
        totalRevenue,
        menuCount: menu.length,
        inStockCount: menu.filter((m) => m.in_stock).length,
        reviewCount,
        subscriberCount
      };
    },

    async close() {
      await client.close();
    }
  };
}

module.exports = { createMongoStore };
