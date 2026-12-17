const crypto = require('crypto');
const { VALID_ORDER_STATUSES } = require('./db');
const { verifyAdminPin, createAdminToken, verifyAdminToken } = require('./auth');

const MAX_BODY_BYTES = 1024 * 1024; // 1MB
const VALID_CATEGORIES = new Set(['breads', 'pastries', 'beverages']);

const DEFAULT_AVATARS = [
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80',
  'https://images.unsplash.com/photo-1580489944761-15a19d654956?auto=format&fit=crop&w=150&q=80',
  'https://images.unsplash.com/photo-1527980965255-d3b416303d12?auto=format&fit=crop&w=150&q=80',
  'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=150&q=80'
];

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') {
    return Promise.resolve(req.body);
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function generateOrderCode(store) {
  for (let i = 0; i < 6; i++) {
    const num = crypto.randomInt(1000, 9999);
    const code = `TDC-${num}`;
    const existing = await store.findOrders({ code });
    if (existing.length === 0) {
      return code;
    }
  }
  return `TDC-${Date.now().toString().slice(-5)}`;
}

function isValidPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

/**
 * Handles all /api/* HTTP requests against an async store provider.
 */
function createApiHandler(storeOrPromise) {
  const startedAt = Date.now();

  return async function handleApiRequest(req, res) {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
      });
      res.end();
      return true;
    }

    const urlObj = new URL(req.url, 'http://localhost');
    const pathname = urlObj.pathname;

    if (!pathname.startsWith('/api')) {
      return false;
    }

    try {
      const store = typeof storeOrPromise === 'function' ? await storeOrPromise() : await storeOrPromise;

      // 1. Health check
      if (req.method === 'GET' && pathname === '/api/health') {
        const stats = await store.getStats();
        sendJson(res, 200, {
          ok: true,
          service: 'The Daily Crust API',
          engine: store.engine,
          uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
          stats
        });
        return true;
      }

      // 2. Store Settings (Owner announcement banner & order pause toggle)
      if (req.method === 'GET' && pathname === '/api/settings') {
        const settings = await store.getSettings();
        sendJson(res, 200, { settings });
        return true;
      }

      if (req.method === 'PATCH' && pathname === '/api/settings') {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Owner login required.' });
          return true;
        }
        const body = await readJsonBody(req);
        const settings = await store.updateSettings(body);
        sendJson(res, 200, { settings });
        return true;
      }

      // 3. Menu endpoints
      if (req.method === 'GET' && pathname === '/api/menu') {
        const category = urlObj.searchParams.get('category') || 'all';
        const search = urlObj.searchParams.get('search') || '';
        const items = await store.listMenu({ category, search });
        sendJson(res, 200, { items, count: items.length });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/menu') {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Please log in as staff.' });
          return true;
        }
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim();
        const category = String(body.category || '').trim().toLowerCase();
        const price = Number(body.price);
        const description = String(body.description || '').trim();

        if (!name || !VALID_CATEGORIES.has(category) || !Number.isFinite(price) || price <= 0 || !description) {
          sendJson(res, 400, {
            error: 'Invalid menu item. Provide name, valid category (breads/pastries/beverages), positive price, and description.'
          });
          return true;
        }

        const item = await store.createMenuItem({
          name,
          category,
          price: Math.round(price),
          unit_info: String(body.unit_info || 'Fresh daily batch').trim(),
          tag: String(body.tag || 'Fresh Bake').trim(),
          description,
          image_url: String(
            body.image_url ||
              'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80'
          ).trim(),
          in_stock: body.in_stock !== false,
          stock_count: Number(body.stock_count ?? 15)
        });
        sendJson(res, 201, { item });
        return true;
      }

      const menuMatch = pathname.match(/^\/api\/menu\/(\d+)$/);
      if (menuMatch) {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Please log in as staff.' });
          return true;
        }
        const id = Number(menuMatch[1]);
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          if (body.price !== undefined && (!Number.isFinite(Number(body.price)) || Number(body.price) <= 0)) {
            sendJson(res, 400, { error: 'Price must be a positive number.' });
            return true;
          }
          if (body.category !== undefined && !VALID_CATEGORIES.has(String(body.category).toLowerCase())) {
            sendJson(res, 400, { error: 'Invalid category.' });
            return true;
          }
          const updated = await store.updateMenuItem(id, body);
          if (!updated) {
            sendJson(res, 404, { error: 'Menu item not found.' });
            return true;
          }
          sendJson(res, 200, { item: updated });
          return true;
        }

        if (req.method === 'DELETE') {
          const deleted = await store.deleteMenuItem(id);
          if (!deleted) {
            sendJson(res, 404, { error: 'Menu item not found.' });
            return true;
          }
          sendJson(res, 200, { deleted: true });
          return true;
        }
      }

      // 4. Reviews endpoints (with pagination, filter, owner reply, featured, delete)
      if (req.method === 'GET' && pathname === '/api/reviews') {
        const allReviews = await store.listReviews();
        const avgRating =
          allReviews.length > 0
            ? Number((allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length).toFixed(1))
            : 5.0;

        const ratingFilter = urlObj.searchParams.get('rating');
        let filtered = allReviews;
        if (ratingFilter === '5') {
          filtered = allReviews.filter((r) => r.rating === 5);
        } else if (ratingFilter === '4-below') {
          filtered = allReviews.filter((r) => r.rating <= 4);
        }

        sendJson(res, 200, {
          reviews: filtered,
          count: filtered.length,
          totalCount: allReviews.length,
          averageRating: avgRating
        });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/reviews') {
        const body = await readJsonBody(req);
        const customer_name = String(body.customer_name || '').trim();
        const role = String(body.role || 'Bakery Customer').trim().slice(0, 60);
        const rating = Number(body.rating);
        const comment = String(body.comment || '').trim();

        if (customer_name.length < 2 || comment.length < 4 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
          sendJson(res, 400, {
            error: 'Please enter your name (2+ chars), rating (1-5), and a short review comment (4+ chars).'
          });
          return true;
        }

        const avatar_url = DEFAULT_AVATARS[crypto.randomInt(0, DEFAULT_AVATARS.length)];
        const review = await store.createReview({
          customer_name: customer_name.slice(0, 80),
          role: role || 'Verified Customer',
          rating,
          comment: comment.slice(0, 500),
          avatar_url
        });
        sendJson(res, 201, { review });
        return true;
      }

      const reviewMatch = pathname.match(/^\/api\/reviews\/(\d+)$/);
      if (reviewMatch) {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Owner login required.' });
          return true;
        }
        const id = Number(reviewMatch[1]);
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const updated = await store.updateReview(id, body);
          if (!updated) {
            sendJson(res, 404, { error: 'Review not found.' });
            return true;
          }
          sendJson(res, 200, { review: updated });
          return true;
        }
        if (req.method === 'DELETE') {
          const deleted = await store.deleteReview(id);
          if (!deleted) {
            sendJson(res, 404, { error: 'Review not found.' });
            return true;
          }
          sendJson(res, 200, { deleted: true });
          return true;
        }
      }

      // 5. Customer Order Creation & Live Order Tracking
      if (req.method === 'POST' && pathname === '/api/orders') {
        const settings = await store.getSettings();
        if (!settings.accepting_orders) {
          sendJson(res, 403, { error: 'Online pre-orders are currently paused by the bakery owner. Please call or WhatsApp us.' });
          return true;
        }

        const body = await readJsonBody(req);
        const customer_name = String(body.customer_name || '').trim();
        const customer_phone = String(body.customer_phone || '').trim();
        const customer_email = String(body.customer_email || '').trim();
        const inquiry_type = String(body.inquiry_type || 'Bakery Pre-Order').trim();
        const reserve_date = String(body.reserve_date || '').trim();
        const notes = String(body.notes || '').trim();
        const rawItems = Array.isArray(body.items) ? body.items : [];

        if (customer_name.length < 2) {
          sendJson(res, 400, { error: 'Please enter your full name.' });
          return true;
        }
        if (!isValidPhone(customer_phone)) {
          sendJson(res, 400, { error: 'Please enter a valid 10-digit phone number.' });
          return true;
        }
        if (customer_email && !isValidEmail(customer_email)) {
          sendJson(res, 400, { error: 'Please enter a valid email address.' });
          return true;
        }
        if (!reserve_date || !/^\d{4}-\d{2}-\d{2}$/.test(reserve_date)) {
          sendJson(res, 400, { error: 'Please select a valid reservation/pickup date.' });
          return true;
        }

        const catalog = await store.listMenu();
        const verifiedItems = [];
        let subtotal_amount = 0;

        for (const entry of rawItems) {
          const qty = Math.max(1, Math.min(25, Number(entry.qty) || 1));
          const matched = catalog.find(
            (m) => (entry.id && m.id === Number(entry.id)) || (entry.name && m.name.toLowerCase() === String(entry.name).toLowerCase())
          );
          if (matched) {
            if (!matched.in_stock) {
              sendJson(res, 400, { error: `Sorry, "${matched.name}" is currently sold out.` });
              return true;
            }
            if (typeof matched.stock_count === 'number' && matched.stock_count < qty) {
              sendJson(res, 400, {
                error: `Only ${matched.stock_count} left of "${matched.name}". Please reduce quantity.`
              });
              return true;
            }
            const subtotal = matched.price * qty;
            subtotal_amount += subtotal;
            verifiedItems.push({
              id: matched.id,
              name: matched.name,
              price: matched.price,
              qty,
              subtotal
            });
          }
        }

        // Server-side promo code validation
        const rawPromo = String(body.promo_code || '').trim().toUpperCase();
        let discount_amount = 0;
        let applied_promo = '';
        if (rawPromo === 'WELCOME10' && subtotal_amount > 0) {
          discount_amount = Math.round(subtotal_amount * 0.1);
          applied_promo = 'WELCOME10';
        } else if (rawPromo === 'SOURDOUGH50' && subtotal_amount >= 250) {
          discount_amount = 50;
          applied_promo = 'SOURDOUGH50';
        }
        const total_amount = Math.max(0, subtotal_amount - discount_amount);

        const order_code = await generateOrderCode(store);
        const promoNote = applied_promo ? ` [Promo: ${applied_promo} (-₹${discount_amount})]` : '';
        const order = await store.createOrder({
          order_code,
          customer_name: customer_name.slice(0, 100),
          customer_phone: customer_phone.slice(0, 25),
          customer_email: customer_email.slice(0, 120),
          inquiry_type: inquiry_type.slice(0, 80),
          reserve_date,
          items: verifiedItems,
          total_amount,
          notes: (notes + promoNote).trim().slice(0, 600)
        });

        // Real inventory deduction in database
        for (const item of verifiedItems) {
          const menuItem = catalog.find((m) => m.id === item.id);
          if (menuItem && typeof menuItem.stock_count === 'number') {
            const nextStock = Math.max(0, menuItem.stock_count - item.qty);
            await store.updateMenuItem(item.id, {
              stock_count: nextStock,
              in_stock: nextStock > 0
            });
          }
        }

        sendJson(res, 201, {
          message: 'Order & reservation saved successfully.',
          order,
          discount_amount,
          applied_promo
        });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/orders/track') {
        const code = urlObj.searchParams.get('code') || '';
        const phone = urlObj.searchParams.get('phone') || '';

        if (!code.trim() && !phone.trim()) {
          sendJson(res, 400, { error: 'Please provide an order code (e.g. TDC-1234) or phone number.' });
          return true;
        }

        const found = await store.findOrders({ code, phone });
        const matches = found.map((o) => ({
          order_code: o.order_code,
          customer_name: o.customer_name,
          inquiry_type: o.inquiry_type,
          reserve_date: o.reserve_date,
          items: o.items,
          total_amount: o.total_amount,
          notes: o.notes,
          status: o.status,
          created_at: o.created_at,
          updated_at: o.updated_at
        }));

        if (matches.length === 0) {
          sendJson(res, 404, { error: 'No matching order found. Please check your Order Code or Phone Number.' });
          return true;
        }

        sendJson(res, 200, { orders: matches });
        return true;
      }

      // 6. Admin Authentication & Order Management
      if (req.method === 'POST' && pathname === '/api/admin/login') {
        const body = await readJsonBody(req);
        if (!verifyAdminPin(String(body.pin || ''))) {
          sendJson(res, 401, { error: 'Invalid staff PIN. Please try again.' });
          return true;
        }
        const token = createAdminToken();
        sendJson(res, 200, { token, expiresInHours: 12 });
        return true;
      }

      if (req.method === 'GET' && pathname === '/api/orders') {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Staff login required.' });
          return true;
        }
        const status = urlObj.searchParams.get('status') || 'All';
        const [orders, stats] = await Promise.all([store.listOrders({ status }), store.getStats()]);
        sendJson(res, 200, { orders, stats });
        return true;
      }

      const orderMatch = pathname.match(/^\/api\/orders\/(\d+)$/);
      if (orderMatch) {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Staff login required.' });
          return true;
        }
        const id = Number(orderMatch[1]);
        if (req.method === 'PATCH') {
          const body = await readJsonBody(req);
          const nextStatus = String(body.status || '').trim();
          if (!VALID_ORDER_STATUSES.includes(nextStatus)) {
            sendJson(res, 400, {
              error: `Invalid status. Allowed: ${VALID_ORDER_STATUSES.join(', ')}`
            });
            return true;
          }
          const updated = await store.updateOrderStatus(id, nextStatus);
          if (!updated) {
            sendJson(res, 404, { error: 'Order not found.' });
            return true;
          }
          sendJson(res, 200, { order: updated });
          return true;
        }

        if (req.method === 'DELETE') {
          const deleted = await store.deleteOrder(id);
          if (!deleted) {
            sendJson(res, 404, { error: 'Order not found.' });
            return true;
          }
          sendJson(res, 200, { deleted: true });
          return true;
        }
      }

      // 7. Newsletter subscription & Owner subscriber list
      if (req.method === 'GET' && pathname === '/api/newsletter') {
        if (!verifyAdminToken(req.headers.authorization)) {
          sendJson(res, 401, { error: 'Unauthorized. Owner login required.' });
          return true;
        }
        const subscribers = await store.listSubscribers();
        sendJson(res, 200, { subscribers, count: subscribers.length });
        return true;
      }

      if (req.method === 'POST' && pathname === '/api/newsletter') {
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim();
        if (!isValidEmail(email)) {
          sendJson(res, 400, { error: 'Please enter a valid email address.' });
          return true;
        }
        const result = await store.subscribeNewsletter(email);
        sendJson(res, result.alreadySubscribed ? 200 : 201, {
          message: result.alreadySubscribed
            ? 'You are already subscribed to our fresh bake alerts!'
            : 'Welcome! You will receive our weekend sourdough & seasonal bake menu.',
          ...result
        });
        return true;
      }

      sendJson(res, 404, { error: `API route not found: ${req.method} ${pathname}` });
      return true;
    } catch (err) {
      if (err.message === 'INVALID_JSON') {
        sendJson(res, 400, { error: 'Invalid JSON request body.' });
        return true;
      }
      if (err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'Request payload too large.' });
        return true;
      }
      console.error('API Error:', err);
      sendJson(res, 500, { error: 'Internal server error.' });
      return true;
    }
  };
}

module.exports = { createApiHandler };
