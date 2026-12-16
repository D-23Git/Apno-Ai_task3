/**
 * Initial seed data for The Daily Crust Artisan Bakery & Cafe.
 */

const INITIAL_MENU_ITEMS = [
  {
    name: 'Classic Country Boule',
    category: 'breads',
    price: 280,
    unit_info: 'Weight: ~750g',
    tag: 'Bestseller',
    description: '36-hour cold fermented sourdough loaf with a blistered crust and open, chewy interior. 100% natural.',
    image_url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80',
    in_stock: 1,
    stock_count: 18
  },
  {
    name: 'Pure Butter Croissant',
    category: 'pastries',
    price: 160,
    unit_info: 'Fresh daily at 7:30 AM',
    tag: 'Signature',
    description: '27 honeycombed layers of laminated pastry prepared with French Normandy butter. Crisp, airy, and rich.',
    image_url: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80',
    in_stock: 1,
    stock_count: 24
  },
  {
    name: 'Rosemary Olive Focaccia',
    category: 'breads',
    price: 240,
    unit_info: 'Olive Oil: Cold-pressed',
    tag: "Chef's Pick",
    description: 'Extra virgin olive oil dough dimpled by hand and topped with Kalamata olives, sea salt flakes, and fresh rosemary.',
    image_url: 'https://images.unsplash.com/photo-1586444248902-2f64eddc13df?auto=format&fit=crop&w=800&q=80',
    in_stock: 1,
    stock_count: 12
  },
  {
    name: '70% Dark Chocolate Tart',
    category: 'pastries',
    price: 220,
    unit_info: 'Gluten-conscious option',
    tag: 'Sweet Treat',
    description: 'Single-origin Belgian dark chocolate ganache encased in a crisp almond shortcrust with sea salt crystals.',
    image_url: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80',
    in_stock: 1,
    stock_count: 10
  },
  {
    name: 'Velvet Flat White',
    category: 'beverages',
    price: 190,
    unit_info: 'Oat / Almond Milk +₹40',
    tag: 'Hot Brew',
    description: 'Double ristretto shot of our Chikmagalur medium roast paired with silky steamed micro-foam milk.',
    image_url: 'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80',
    in_stock: 1,
    stock_count: 50
  },
  {
    name: '18-Hr Citrus Cold Brew',
    category: 'beverages',
    price: 210,
    unit_info: 'Low acidity, high energy',
    tag: 'Cold Brew',
    description: 'Steeped slow for 18 hours in filtered cold water. Finished with a twist of fresh Valencia orange peel.',
    image_url: 'https://images.unsplash.com/photo-1517256064527-09c73fc73e38?auto=format&fit=crop&w=800&q=80',
    in_stock: 1,
    stock_count: 30
  }
];

const INITIAL_REVIEWS = [
  {
    customer_name: 'Priya Sengupta',
    role: 'Architect & Regular since 2021',
    rating: 5,
    comment: 'Hands down the best sourdough in Pune! The crust has that authentic European chew and caramelization. Their garlic herb cream cheese with warm sourdough is our Sunday ritual.',
    avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=150&q=80',
    owner_reply: 'Thank you so much Priya! Sunday mornings are always brighter with regulars like you.',
    replied_at: '2026-12-01T09:00:00.000Z',
    is_featured: 1
  },
  {
    customer_name: 'Rohan Kulkarni',
    role: 'Senior UI Engineer',
    rating: 5,
    comment: 'I work remotely from the cafe corner two days a week. High-speed Wi-Fi, peaceful music, and the almond croissant with a flat white makes deep work feel like a vacation.',
    avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=150&q=80',
    owner_reply: '',
    replied_at: '',
    is_featured: 0
  },
  {
    customer_name: 'Ananya Deshmukh',
    role: 'Food Blogger & Stylist',
    rating: 5,
    comment: 'Ordered their custom sourdough gift hamper for my sister’s birthday. The team even hand-wrote our message on kraft paper. Beautiful presentation and exquisite taste!',
    avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80',
    owner_reply: '',
    replied_at: '',
    is_featured: 0
  },
  {
    customer_name: 'Vikram Joshi',
    role: 'Marathon Runner & Cafe Regular',
    rating: 5,
    comment: 'Their 18-hour citrus cold brew after a morning run on FC Road is unbeatable. Also love that the Country Boule has zero preservatives.',
    avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=150&q=80',
    owner_reply: '',
    replied_at: '',
    is_featured: 0
  }
];

const INITIAL_SETTINGS = {
  announcement_text: '🔥 Morning Sourdough & Croissant batch out at 7:30 AM · Pre-order online for pickup!',
  announcement_enabled: 1,
  accepting_orders: 1,
  daily_special_note: "Chef's Special: Rosemary Olive Focaccia + Velvet Flat White Combo",
  updated_at: '2026-12-01T08:00:00.000Z'
};

module.exports = { INITIAL_MENU_ITEMS, INITIAL_REVIEWS, INITIAL_SETTINGS };
