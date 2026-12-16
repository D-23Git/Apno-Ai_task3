const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createAppServer } = require('../server');

let server;
let baseUrl;
let adminToken;
let createdOrderId;
let createdOrderCode;
let createdMenuId;

describe('The Daily Crust Full-Stack API', () => {
  before(async () => {
    server = createAppServer({ inMemory: true });
    await server.getStore();
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      const store = await server.getStore();
      await store.close();
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('serves index.html and admin.html over HTTP and blocks internal files', async () => {
    const homeRes = await fetch(`${baseUrl}/`);
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.ok(homeHtml.includes('The Daily Crust'));

    const adminRes = await fetch(`${baseUrl}/admin`);
    assert.equal(adminRes.status, 200);

    const blockedRes = await fetch(`${baseUrl}/backend/db.js`);
    assert.equal(blockedRes.status, 404);
  });

  it('returns health check and seeded menu items with category filtering', async () => {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.stats.menuCount, 6);

    const menuRes = await fetch(`${baseUrl}/api/menu?category=breads`);
    assert.equal(menuRes.status, 200);
    const menuData = await menuRes.json();
    assert.equal(menuData.items.length, 2);
    assert.ok(menuData.items.every((item) => item.category === 'breads'));
  });

  it('creates a real customer order with server-calculated total and tracks it by code and phone', async () => {
    const badRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer_name: 'A', customer_phone: '123', reserve_date: '2026-12-20' })
    });
    assert.equal(badRes.status, 400);

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Dnyaneshwari Badhe',
        customer_phone: '9823045678',
        customer_email: 'dnyaneshwari@example.com',
        inquiry_type: 'Bakery Pre-Order',
        reserve_date: '2026-12-20',
        notes: 'Please slice the sourdough loaf',
        items: [
          { id: 1, qty: 2 },
          { id: 2, qty: 1 }
        ]
      })
    });
    assert.equal(orderRes.status, 201);
    const orderPayload = await orderRes.json();
    assert.equal(orderPayload.order.total_amount, 720);
    assert.equal(orderPayload.order.status, 'Pending');
    assert.match(orderPayload.order.order_code, /^TDC-\d+$/);

    createdOrderId = orderPayload.order.id;
    createdOrderCode = orderPayload.order.order_code;

    const trackCodeRes = await fetch(`${baseUrl}/api/orders/track?code=${createdOrderCode}`);
    assert.equal(trackCodeRes.status, 200);
    const tracked = await trackCodeRes.json();
    assert.equal(tracked.orders[0].order_code, createdOrderCode);
    assert.equal(tracked.orders[0].total_amount, 720);

    const trackPhoneRes = await fetch(`${baseUrl}/api/orders/track?phone=9823045678`);
    assert.equal(trackPhoneRes.status, 200);
    const trackedPhone = await trackPhoneRes.json();
    assert.equal(trackedPhone.orders.length, 1);
  });

  it('publishes and retrieves customer reviews with updated average rating', async () => {
    const postRes = await fetch(`${baseUrl}/api/reviews`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Meera Joshi',
        role: 'Sourdough Enthusiast',
        rating: 4,
        comment: 'Warm focaccia and velvet flat white were incredible!'
      })
    });
    assert.equal(postRes.status, 201);

    const getRes = await fetch(`${baseUrl}/api/reviews`);
    assert.equal(getRes.status, 200);
    const data = await getRes.json();
    assert.equal(data.count, 4);
    assert.equal(data.averageRating, 4.8);
  });

  it('enforces admin authentication and allows order status + menu management', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/orders`);
    assert.equal(unauthRes.status, 401);

    const badLogin = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'wrong' })
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: 'bakery2026' })
    });
    assert.equal(loginRes.status, 200);
    adminToken = (await loginRes.json()).token;

    const patchOrderRes = await fetch(`${baseUrl}/api/orders/${createdOrderId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ status: 'Baking' })
    });
    assert.equal(patchOrderRes.status, 200);
    assert.equal((await patchOrderRes.json()).order.status, 'Baking');

    const addMenuRes = await fetch(`${baseUrl}/api/menu`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        name: 'Cinnamon Babka',
        category: 'pastries',
        price: 260,
        description: 'Braided brioche swirled with dark chocolate and Ceylon cinnamon.'
      })
    });
    assert.equal(addMenuRes.status, 201);
    createdMenuId = (await addMenuRes.json()).item.id;

    const toggleStockRes = await fetch(`${baseUrl}/api/menu/${createdMenuId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ in_stock: false })
    });
    assert.equal(toggleStockRes.status, 200);
    assert.equal((await toggleStockRes.json()).item.in_stock, 0);

    const delMenuRes = await fetch(`${baseUrl}/api/menu/${createdMenuId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(delMenuRes.status, 200);
  });

  it('handles newsletter subscriptions cleanly', async () => {
    const subRes = await fetch(`${baseUrl}/api/newsletter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'baker@example.com' })
    });
    assert.equal(subRes.status, 201);

    const dupRes = await fetch(`${baseUrl}/api/newsletter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'baker@example.com' })
    });
    assert.equal(dupRes.status, 200);
    assert.equal((await dupRes.json()).alreadySubscribed, true);
  });
});
