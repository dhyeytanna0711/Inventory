// ============================================
// CoreInventory Backend — server.js
// Node.js + Express + MySQL2
// ============================================
// Setup:
//   npm install express mysql2 cors dotenv bcryptjs jsonwebtoken
//   node server.js
// ============================================

const express = require('express');
const mysql   = require('mysql2/promise');
const cors    = require('cors');
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// ── DB Connection Pool ───────────────────────
const db = mysql.createPool({
  host:     process.env.DB_HOST     || 'localhost',
  user:     process.env.DB_USER     || 'root',
  password: process.env.DB_PASS     || '',
  database: process.env.DB_NAME     || 'coreinventory',
  waitForConnections: true,
  connectionLimit: 10,
});

const JWT_SECRET = process.env.JWT_SECRET || 'coreinventory_secret_key';

// ── Auth Middleware ──────────────────────────
function auth(req, res, next) {
  const token = req.headers['authorization']?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ============================================
// AUTH ROUTES
// ============================================

// POST /api/auth/signup
app.post('/api/auth/signup', async (req, res) => {
  const { first_name, last_name, email, password, role } = req.body;
  if (!first_name || !email || !password)
    return res.status(400).json({ error: 'Missing fields' });
  try {
    const hash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
      'INSERT INTO users (first_name,last_name,email,password,role) VALUES (?,?,?,?,?)',
      [first_name, last_name, email, hash, role || 'staff']
    );
    const token = jwt.sign({ id: result.insertId, email, role }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: result.insertId, first_name, last_name, email, role } });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
    res.status(500).json({ error: e.message });
  }
});

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body;
  try {
    const [rows] = await db.query('SELECT * FROM users WHERE email=?', [email]);
    if (!rows.length) return res.status(401).json({ error: 'Invalid credentials' });
    const user = rows[0];
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, first_name: user.first_name, last_name: user.last_name, email: user.email, role: user.role } });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================
// DASHBOARD / ANALYTICS ROUTES
// ============================================

// GET /api/analytics/kpis
// Returns all 5 KPI cards data
app.get('/api/analytics/kpis', auth, async (req, res) => {
  try {
    const [[products]]      = await db.query('SELECT COUNT(*) AS total FROM products');
    const [[lowStock]]      = await db.query(`
      SELECT COUNT(*) AS total FROM (
        SELECT p.id FROM products p
        LEFT JOIN stock s ON p.id=s.product_id
        GROUP BY p.id
        HAVING COALESCE(SUM(s.quantity),0) <= p.reorder_qty
      ) t`);
    const [[pendingRec]]    = await db.query(`SELECT COUNT(*) AS total FROM receipts WHERE status IN ('draft','waiting','ready')`);
    const [[pendingDel]]    = await db.query(`SELECT COUNT(*) AS total FROM deliveries WHERE status IN ('draft','waiting','ready')`);
    const [[transfers]]     = await db.query(`SELECT COUNT(*) AS total FROM stock_moves WHERE move_type='internal' AND DATE(moved_at)=CURDATE()`);

    res.json({
      total_products:   products.total,
      low_stock:        lowStock.total,
      pending_receipts: pendingRec.total,
      pending_deliveries: pendingDel.total,
      internal_transfers: transfers.total,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/monthly-receipts
// Monthly receipt count for last 6 months
app.get('/api/analytics/monthly-receipts', auth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT DATE_FORMAT(validated_at,'%b %Y') AS month,
             DATE_FORMAT(validated_at,'%Y-%m') AS sort_key,
             COUNT(*) AS total
      FROM receipts
      WHERE status='done'
        AND validated_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY sort_key, month
      ORDER BY sort_key ASC
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/monthly-deliveries
// Monthly delivery count for last 6 months
app.get('/api/analytics/monthly-deliveries', auth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT DATE_FORMAT(validated_at,'%b %Y') AS month,
             DATE_FORMAT(validated_at,'%Y-%m') AS sort_key,
             COUNT(*) AS total
      FROM deliveries
      WHERE status='done'
        AND validated_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY sort_key, month
      ORDER BY sort_key ASC
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/stock-levels
// Current stock level per product
app.get('/api/analytics/stock-levels', auth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT p.name, p.sku, p.unit, p.reorder_qty,
             COALESCE(SUM(s.quantity),0) AS total_qty,
             IF(COALESCE(SUM(s.quantity),0)=0,'out',
               IF(COALESCE(SUM(s.quantity),0) <= p.reorder_qty,'low','ok')) AS status
      FROM products p
      LEFT JOIN stock s ON p.id = s.product_id
      GROUP BY p.id
      ORDER BY total_qty ASC
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/delivery-performance
// On-time vs late deliveries
app.get('/api/analytics/delivery-performance', auth, async (req, res) => {
  try {
    const [[row]] = await db.query(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN DATE(validated_at) <= scheduled_date THEN 1 ELSE 0 END) AS on_time,
        SUM(CASE WHEN DATE(validated_at) > scheduled_date  THEN 1 ELSE 0 END) AS late
      FROM deliveries
      WHERE status='done'
    `);
    res.json(row);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/top-products
// Top 7 most received products
app.get('/api/analytics/top-products', auth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT p.name, p.unit, SUM(rl.done_qty) AS total_received
      FROM receipt_lines rl
      JOIN products p  ON rl.product_id = p.id
      JOIN receipts r  ON rl.receipt_id = r.id
      WHERE r.status='done'
        AND r.validated_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY p.id
      ORDER BY total_received DESC
      LIMIT 7
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/moves-by-type
// Stock moves breakdown by type per month
app.get('/api/analytics/moves-by-type', auth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT DATE_FORMAT(moved_at,'%b %Y') AS month,
             DATE_FORMAT(moved_at,'%Y-%m') AS sort_key,
             move_type, COUNT(*) AS total
      FROM stock_moves
      WHERE moved_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY sort_key, month, move_type
      ORDER BY sort_key ASC
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/analytics/low-stock-alerts
app.get('/api/analytics/low-stock-alerts', auth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT p.name, p.sku, p.unit, p.reorder_qty,
             COALESCE(SUM(s.quantity),0) AS qty,
             w.name AS warehouse
      FROM products p
      LEFT JOIN stock s ON p.id = s.product_id
      LEFT JOIN locations l ON s.location_id = l.id
      LEFT JOIN warehouses w ON l.warehouse_id = w.id
      GROUP BY p.id, w.id
      HAVING qty <= p.reorder_qty
      ORDER BY qty ASC
      LIMIT 10
    `);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============================================
// PRODUCTS ROUTES
// ============================================

app.get('/api/products', auth, async (req, res) => {
  const [rows] = await db.query(`
    SELECT p.*, c.name AS category,
           COALESCE(SUM(s.quantity),0) AS total_qty
    FROM products p
    LEFT JOIN categories c ON p.category_id=c.id
    LEFT JOIN stock s ON p.id=s.product_id
    GROUP BY p.id ORDER BY p.name
  `);
  res.json(rows);
});

app.post('/api/products', auth, async (req, res) => {
  const { name, sku, category_id, unit, reorder_qty } = req.body;
  const [r] = await db.query(
    'INSERT INTO products (name,sku,category_id,unit,reorder_qty) VALUES (?,?,?,?,?)',
    [name, sku, category_id, unit, reorder_qty || 10]
  );
  res.json({ id: r.insertId });
});

// ============================================
// RECEIPTS ROUTES
// ============================================

app.get('/api/receipts', auth, async (req, res) => {
  const [rows] = await db.query(`
    SELECT r.*, w.name AS dest_warehouse
    FROM receipts r JOIN warehouses w ON r.dest_wh_id=w.id
    ORDER BY r.created_at DESC
  `);
  res.json(rows);
});

app.get('/api/receipts/:id', auth, async (req, res) => {
  const [[receipt]] = await db.query(`
    SELECT r.*, w.name AS dest_warehouse FROM receipts r
    JOIN warehouses w ON r.dest_wh_id=w.id WHERE r.id=?`, [req.params.id]);
  const [lines] = await db.query(`
    SELECT rl.*, p.name AS product_name, p.sku FROM receipt_lines rl
    JOIN products p ON rl.product_id=p.id WHERE rl.receipt_id=?`, [req.params.id]);
  res.json({ ...receipt, lines });
});

app.post('/api/receipts', auth, async (req, res) => {
  const { supplier, dest_wh_id, scheduled_date, source_doc, responsible, notes, lines } = req.body;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const year = new Date().getFullYear();
    const [[{ cnt }]] = await conn.query('SELECT COUNT(*)+1 AS cnt FROM receipts WHERE YEAR(created_at)=?', [year]);
    const ref = `REC/${year}/${String(cnt).padStart(4,'0')}`;
    const [r] = await conn.query(
      'INSERT INTO receipts (reference,supplier,dest_wh_id,scheduled_date,source_doc,responsible,notes,status,created_by) VALUES (?,?,?,?,?,?,?,?,?)',
      [ref, supplier, dest_wh_id, scheduled_date, source_doc, responsible, notes, 'draft', req.user.id]
    );
    if (lines?.length) {
      for (const l of lines) {
        await conn.query('INSERT INTO receipt_lines (receipt_id,product_id,demand_qty,done_qty) VALUES (?,?,?,?)',
          [r.insertId, l.product_id, l.demand_qty, l.done_qty || 0]);
      }
    }
    await conn.commit();
    res.json({ id: r.insertId, reference: ref });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ error: e.message });
  } finally {
    conn.release();
  }
});

// PUT /api/receipts/:id/validate — marks done, increases stock
app.put('/api/receipts/:id/validate', auth, async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[rec]] = await conn.query('SELECT * FROM receipts WHERE id=?', [req.params.id]);
    if (rec.status === 'done') return res.status(400).json({ error: 'Already validated' });

    const [lines] = await conn.query(
      'SELECT rl.*, p.id AS pid FROM receipt_lines rl JOIN products p ON rl.product_id=p.id WHERE rl.receipt_id=?',
      [req.params.id]
    );
    // Get default location for destination warehouse
    const [[loc]] = await conn.query('SELECT id FROM locations WHERE warehouse_id=? LIMIT 1', [rec.dest_wh_id]);

    for (const l of lines) {
      await conn.query(`
        INSERT INTO stock (product_id, location_id, quantity) VALUES (?,?,?)
        ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`,
        [l.product_id, loc.id, l.done_qty || l.demand_qty]
      );
      await conn.query(`
        INSERT INTO stock_moves (move_type,product_id,to_loc_id,qty,ref_id,reference,moved_by)
        VALUES ('receipt',?,?,?,?,?,?)`,
        [l.product_id, loc.id, l.done_qty || l.demand_qty, rec.id, rec.reference, req.user.id]
      );
    }
    await conn.query(
      'UPDATE receipts SET status=?, validated_at=NOW() WHERE id=?',
      ['done', req.params.id]
    );
    await conn.commit();
    res.json({ success: true });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ error: e.message });
  } finally {
    conn.release();
  }
});

// ============================================
// DELIVERIES ROUTES
// ============================================

app.get('/api/deliveries', auth, async (req, res) => {
  const [rows] = await db.query(`
    SELECT d.*, w.name AS src_warehouse
    FROM deliveries d JOIN warehouses w ON d.src_wh_id=w.id
    ORDER BY d.created_at DESC
  `);
  res.json(rows);
});

app.post('/api/deliveries', auth, async (req, res) => {
  const { customer, src_wh_id, scheduled_date, source_doc, responsible, delivery_addr, lines } = req.body;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const year = new Date().getFullYear();
    const [[{ cnt }]] = await conn.query('SELECT COUNT(*)+1 AS cnt FROM deliveries WHERE YEAR(created_at)=?', [year]);
    const ref = `DEL/${year}/${String(cnt).padStart(4,'0')}`;
    const [r] = await conn.query(
      'INSERT INTO deliveries (reference,customer,src_wh_id,scheduled_date,source_doc,responsible,delivery_addr,status,created_by) VALUES (?,?,?,?,?,?,?,?,?)',
      [ref, customer, src_wh_id, scheduled_date, source_doc, responsible, delivery_addr, 'draft', req.user.id]
    );
    if (lines?.length) {
      for (const l of lines) {
        await conn.query('INSERT INTO delivery_lines (delivery_id,product_id,ordered_qty,done_qty) VALUES (?,?,?,?)',
          [r.insertId, l.product_id, l.ordered_qty, 0]);
      }
    }
    await conn.commit();
    res.json({ id: r.insertId, reference: ref });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ error: e.message });
  } finally {
    conn.release();
  }
});

// PUT /api/deliveries/:id/validate — marks done, decreases stock
app.put('/api/deliveries/:id/validate', auth, async (req, res) => {
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [[del]] = await conn.query('SELECT * FROM deliveries WHERE id=?', [req.params.id]);
    if (del.status === 'done') return res.status(400).json({ error: 'Already delivered' });

    const [lines] = await conn.query(
      'SELECT * FROM delivery_lines WHERE delivery_id=?', [req.params.id]
    );
    const [[loc]] = await conn.query('SELECT id FROM locations WHERE warehouse_id=? LIMIT 1', [del.src_wh_id]);

    for (const l of lines) {
      await conn.query(
        'UPDATE stock SET quantity = quantity - ? WHERE product_id=? AND location_id=?',
        [l.done_qty || l.ordered_qty, l.product_id, loc.id]
      );
      await conn.query(`
        INSERT INTO stock_moves (move_type,product_id,from_loc_id,qty,ref_id,reference,moved_by)
        VALUES ('delivery',?,?,?,?,?,?)`,
        [l.product_id, loc.id, l.done_qty || l.ordered_qty, del.id, del.reference, req.user.id]
      );
    }
    await conn.query(
      'UPDATE deliveries SET status=?, step=2, validated_at=NOW() WHERE id=?',
      ['done', req.params.id]
    );
    await conn.commit();
    res.json({ success: true });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ error: e.message });
  } finally {
    conn.release();
  }
});

// ============================================
// ADJUSTMENTS ROUTE
// ============================================

app.post('/api/adjustments', auth, async (req, res) => {
  const { product_id, location_id, recorded_qty, physical_qty, reason, notes } = req.body;
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      'INSERT INTO adjustments (product_id,location_id,recorded_qty,physical_qty,reason,notes,adjusted_by) VALUES (?,?,?,?,?,?,?)',
      [product_id, location_id, recorded_qty, physical_qty, reason, notes, req.user.id]
    );
    await conn.query(
      'UPDATE stock SET quantity=? WHERE product_id=? AND location_id=?',
      [physical_qty, product_id, location_id]
    );
    const diff = physical_qty - recorded_qty;
    await conn.query(`
      INSERT INTO stock_moves (move_type,product_id,${diff>0?'to_loc_id':'from_loc_id'},qty,notes,moved_by)
      VALUES ('adjustment',?,?,?,?,?)`,
      [product_id, location_id, Math.abs(diff), reason, req.user.id]
    );
    await conn.commit();
    res.json({ success: true });
  } catch (e) {
    await conn.rollback();
    res.status(500).json({ error: e.message });
  } finally {
    conn.release();
  }
});

// ============================================
// START SERVER
// ============================================
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`CoreInventory API running on http://localhost:${PORT}`));
