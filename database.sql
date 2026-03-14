-- ============================================
-- CoreInventory MySQL Schema
-- Run this in MySQL Workbench or phpMyAdmin
-- ============================================

CREATE DATABASE IF NOT EXISTS coreinventory;
USE coreinventory;

-- ── Users ──────────────────────────────────
CREATE TABLE users (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  first_name  VARCHAR(100) NOT NULL,
  last_name   VARCHAR(100) NOT NULL,
  email       VARCHAR(255) NOT NULL UNIQUE,
  password    VARCHAR(255) NOT NULL,         -- bcrypt hashed
  role        ENUM('manager','staff') DEFAULT 'staff',
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── Warehouses ─────────────────────────────
CREATE TABLE warehouses (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(150) NOT NULL,
  code        VARCHAR(20)  NOT NULL UNIQUE,
  address     TEXT,
  created_at  DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- ── Locations (inside a warehouse) ─────────
CREATE TABLE locations (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  warehouse_id INT NOT NULL,
  name         VARCHAR(150) NOT NULL,
  code         VARCHAR(30)  NOT NULL UNIQUE,
  type         ENUM('rack','shelf','bay','cold_room','floor','other') DEFAULT 'rack',
  FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE
);

-- ── Product Categories ──────────────────────
CREATE TABLE categories (
  id    INT AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(100) NOT NULL UNIQUE
);

-- ── Products ───────────────────────────────
CREATE TABLE products (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(200) NOT NULL,
  sku          VARCHAR(100) NOT NULL UNIQUE,
  category_id  INT,
  unit         ENUM('pcs','kg','m','litre','box') DEFAULT 'pcs',
  reorder_qty  INT DEFAULT 10,               -- low stock threshold
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
);

-- ── Stock (per product per location) ───────
CREATE TABLE stock (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  product_id   INT NOT NULL,
  location_id  INT NOT NULL,
  quantity     DECIMAL(10,2) DEFAULT 0,
  UNIQUE KEY uq_prod_loc (product_id, location_id),
  FOREIGN KEY (product_id)  REFERENCES products(id)  ON DELETE CASCADE,
  FOREIGN KEY (location_id) REFERENCES locations(id) ON DELETE CASCADE
);

-- ── Receipts ───────────────────────────────
CREATE TABLE receipts (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  reference    VARCHAR(50) NOT NULL UNIQUE,  -- e.g. REC/2024/0041
  supplier     VARCHAR(200) NOT NULL,
  dest_wh_id   INT NOT NULL,
  scheduled_date DATE,
  source_doc   VARCHAR(100),
  responsible  VARCHAR(150),
  status       ENUM('draft','waiting','ready','done','cancelled') DEFAULT 'draft',
  notes        TEXT,
  created_by   INT,
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  validated_at DATETIME,
  FOREIGN KEY (dest_wh_id) REFERENCES warehouses(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

-- ── Receipt Lines ───────────────────────────
CREATE TABLE receipt_lines (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  receipt_id  INT NOT NULL,
  product_id  INT NOT NULL,
  demand_qty  DECIMAL(10,2) DEFAULT 0,
  done_qty    DECIMAL(10,2) DEFAULT 0,
  FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- ── Delivery Orders ─────────────────────────
CREATE TABLE deliveries (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  reference     VARCHAR(50) NOT NULL UNIQUE,
  customer      VARCHAR(200) NOT NULL,
  src_wh_id     INT NOT NULL,
  scheduled_date DATE,
  source_doc    VARCHAR(100),
  responsible   VARCHAR(150),
  delivery_addr TEXT,
  step          TINYINT DEFAULT 0,           -- 0=pick,1=pack,2=done
  status        ENUM('draft','waiting','ready','done','cancelled') DEFAULT 'draft',
  created_by    INT,
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  validated_at  DATETIME,
  FOREIGN KEY (src_wh_id) REFERENCES warehouses(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

-- ── Delivery Lines ──────────────────────────
CREATE TABLE delivery_lines (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  delivery_id  INT NOT NULL,
  product_id   INT NOT NULL,
  ordered_qty  DECIMAL(10,2) DEFAULT 0,
  done_qty     DECIMAL(10,2) DEFAULT 0,
  FOREIGN KEY (delivery_id) REFERENCES deliveries(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id)  REFERENCES products(id)
);

-- ── Stock Moves (Ledger) ────────────────────
-- Every stock change is logged here
CREATE TABLE stock_moves (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  move_type    ENUM('receipt','delivery','internal','adjustment') NOT NULL,
  product_id   INT NOT NULL,
  from_loc_id  INT,                          -- NULL for incoming
  to_loc_id    INT,                          -- NULL for outgoing
  qty          DECIMAL(10,2) NOT NULL,       -- always positive; direction from move_type
  ref_id       INT,                          -- receipt/delivery/adjustment id
  reference    VARCHAR(50),
  notes        TEXT,
  moved_by     INT,
  moved_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id)  REFERENCES products(id),
  FOREIGN KEY (from_loc_id) REFERENCES locations(id) ON DELETE SET NULL,
  FOREIGN KEY (to_loc_id)   REFERENCES locations(id) ON DELETE SET NULL,
  FOREIGN KEY (moved_by)    REFERENCES users(id)
);

-- ── Adjustments ─────────────────────────────
CREATE TABLE adjustments (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  product_id   INT NOT NULL,
  location_id  INT NOT NULL,
  recorded_qty DECIMAL(10,2) NOT NULL,
  physical_qty DECIMAL(10,2) NOT NULL,
  difference   DECIMAL(10,2) GENERATED ALWAYS AS (physical_qty - recorded_qty) STORED,
  reason       VARCHAR(100),
  notes        TEXT,
  adjusted_by  INT,
  adjusted_at  DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id)  REFERENCES products(id),
  FOREIGN KEY (location_id) REFERENCES locations(id),
  FOREIGN KEY (adjusted_by) REFERENCES users(id)
);

-- ============================================
-- SAMPLE DATA
-- ============================================

INSERT INTO warehouses (name, code, address) VALUES
('Main Warehouse',   'WH-001', 'B-12, GIDC Estate, Ahmedabad'),
('Production Floor', 'WH-002', 'Block C, Naroda Industrial Area'),
('Warehouse 2',      'WH-003', 'Odhav Ring Road, Ahmedabad');

INSERT INTO locations (warehouse_id, name, code, type) VALUES
(1,'Rack A Row 1','RA-R1','rack'),
(1,'Rack A Row 2','RA-R2','rack'),
(1,'Cold Storage','CS-01','cold_room'),
(1,'Receiving Bay','RB-01','bay'),
(2,'Production Rack 1','PR-01','rack'),
(2,'Production Rack 2','PR-02','rack'),
(3,'Shelf B WH2','SB-WH2','shelf');

INSERT INTO categories (name) VALUES
('Raw Material'),('Electrical'),('Components'),('Fasteners'),('Plumbing'),('Sealing');

INSERT INTO products (name, sku, category_id, unit, reorder_qty) VALUES
('Steel Rods 10mm',    'STL-10',  1, 'kg',  50),
('Aluminium Sheets',   'ALU-SH',  1, 'pcs', 20),
('Copper Wire 2.5mm',  'CW-25',   2, 'm',   30),
('Plastic Casing B',   'PC-B2',   3, 'pcs', 25),
('Iron Bolts M8',      'IB-M8',   4, 'pcs', 500),
('PVC Pipes 20mm',     'PVC-20',  5, 'm',   100),
('Rubber Gaskets',     'RB-GK',   6, 'pcs', 200);

INSERT INTO stock (product_id, location_id, quantity) VALUES
(1,1,0),(2,7,0),(3,5,3),(4,1,5),(5,1,2400),(6,1,820),(7,1,1500);

-- Sample receipts (last 6 months for analytics)
INSERT INTO receipts (reference,supplier,dest_wh_id,scheduled_date,source_doc,status,validated_at) VALUES
('REC/2024/0001','Steel Corp Ltd',     1,'2024-10-05','PO-001','done','2024-10-05 10:00:00'),
('REC/2024/0002','Copper Traders',     2,'2024-10-12','PO-002','done','2024-10-12 09:00:00'),
('REC/2024/0003','PVC Masters',        1,'2024-11-03','PO-003','done','2024-11-03 11:00:00'),
('REC/2024/0004','FastFix Supplies',   1,'2024-11-18','PO-004','done','2024-11-18 14:00:00'),
('REC/2024/0005','Aluminium Works',    3,'2024-11-25','PO-005','done','2024-11-25 10:30:00'),
('REC/2024/0006','Steel Corp Ltd',     1,'2024-12-02','PO-006','done','2024-12-02 09:00:00'),
('REC/2024/0007','Copper Traders',     2,'2024-12-10','PO-007','done','2024-12-10 11:00:00'),
('REC/2024/0008','FastFix Supplies',   1,'2024-12-20','PO-008','done','2024-12-20 15:00:00'),
('REC/2024/0009','PVC Masters',        1,'2025-01-06','PO-009','done','2025-01-06 10:00:00'),
('REC/2024/0010','Steel Corp Ltd',     1,'2025-01-14','PO-010','done','2025-01-14 09:30:00'),
('REC/2024/0011','Aluminium Works',    3,'2025-01-22','PO-011','done','2025-01-22 11:00:00'),
('REC/2024/0012','Copper Traders',     2,'2025-02-05','PO-012','done','2025-02-05 10:00:00'),
('REC/2024/0013','Steel Corp Ltd',     1,'2025-02-14','PO-013','done','2025-02-14 09:00:00'),
('REC/2024/0014','FastFix Supplies',   1,'2025-02-25','PO-014','done','2025-02-25 14:00:00'),
('REC/2024/0015','PVC Masters',        1,'2025-03-03','PO-015','done','2025-03-03 10:00:00'),
('REC/2024/0016','Aluminium Works',    3,'2025-03-10','PO-016','done','2025-03-10 11:00:00'),
('REC/2024/0039','Copper Traders',     2,'2026-03-12','PO-039','done','2026-03-12 09:00:00'),
('REC/2024/0040','Aluminium Works',    3,'2026-03-13','PO-040','done','2026-03-13 14:00:00'),
('REC/2024/0041','Steel Corp Ltd',     1,'2026-03-14','PO-041','ready',NULL);

-- Sample deliveries
INSERT INTO deliveries (reference,customer,src_wh_id,scheduled_date,source_doc,status,validated_at) VALUES
('DEL/2024/0001','Sharma Enterprises', 1,'2024-10-07','SO-001','done','2024-10-07 15:00:00'),
('DEL/2024/0002','Gujarat Industries', 1,'2024-10-15','SO-002','done','2024-10-15 14:00:00'),
('DEL/2024/0003','Patel Construction', 1,'2024-11-05','SO-003','done','2024-11-05 16:00:00'),
('DEL/2024/0004','Mehta Traders',      1,'2024-11-20','SO-004','done','2024-11-20 13:00:00'),
('DEL/2024/0005','Rajkot Exports',     2,'2024-11-28','SO-005','done','2024-11-28 15:00:00'),
('DEL/2024/0006','Sharma Enterprises', 1,'2024-12-04','SO-006','done','2024-12-04 14:00:00'),
('DEL/2024/0007','Gujarat Industries', 1,'2024-12-12','SO-007','done','2024-12-12 15:00:00'),
('DEL/2024/0008','Patel Construction', 1,'2024-12-22','SO-008','done','2024-12-22 16:00:00'),
('DEL/2024/0009','Mehta Traders',      1,'2025-01-08','SO-009','done','2025-01-08 13:00:00'),
('DEL/2024/0010','Rajkot Exports',     2,'2025-01-16','SO-010','done','2025-01-16 15:00:00'),
('DEL/2024/0011','Sharma Enterprises', 1,'2025-01-24','SO-011','done','2025-01-24 14:00:00'),
('DEL/2024/0012','Gujarat Industries', 1,'2025-02-07','SO-012','done','2025-02-07 15:00:00'),
('DEL/2024/0013','Patel Construction', 1,'2025-02-16','SO-013','done','2025-02-16 16:00:00'),
('DEL/2024/0014','Mehta Traders',      1,'2025-02-27','SO-014','done','2025-02-27 13:00:00'),
('DEL/2024/0015','Sharma Enterprises', 1,'2025-03-05','SO-015','done','2025-03-05 14:00:00'),
('DEL/2024/0016','Gujarat Industries', 2,'2025-03-12','SO-016','done','2025-03-12 15:00:00'),
('DEL/2024/0086','Gujarat Industries', 3,'2026-03-13','SO-086','done','2026-03-13 15:00:00'),
('DEL/2024/0087','Patel Construction', 1,'2026-03-14','SO-087','waiting',NULL),
('DEL/2024/0088','Sharma Enterprises', 1,'2026-03-14','SO-088','ready',NULL);

-- ============================================
-- ANALYTICS QUERIES (used by backend API)
-- ============================================

-- 1. Monthly receipts count (last 6 months)
-- SELECT DATE_FORMAT(validated_at,'%Y-%m') AS month, COUNT(*) AS total
-- FROM receipts WHERE status='done' AND validated_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
-- GROUP BY month ORDER BY month;

-- 2. Monthly deliveries count (last 6 months)
-- SELECT DATE_FORMAT(validated_at,'%Y-%m') AS month, COUNT(*) AS total
-- FROM deliveries WHERE status='done' AND validated_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
-- GROUP BY month ORDER BY month;

-- 3. Stock levels per product
-- SELECT p.name, p.sku, p.unit, COALESCE(SUM(s.quantity),0) AS total_qty,
--        p.reorder_qty, IF(SUM(s.quantity)=0,'out', IF(SUM(s.quantity)<p.reorder_qty,'low','ok')) AS status
-- FROM products p LEFT JOIN stock s ON p.id=s.product_id
-- GROUP BY p.id ORDER BY total_qty ASC;

-- 4. Top products received (last 6 months)
-- SELECT p.name, SUM(rl.done_qty) AS total_received
-- FROM receipt_lines rl JOIN products p ON rl.product_id=p.id
-- JOIN receipts r ON rl.receipt_id=r.id
-- WHERE r.status='done' AND r.validated_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
-- GROUP BY p.id ORDER BY total_received DESC LIMIT 7;

-- 5. Delivery performance (on time vs late)
-- SELECT COUNT(*) AS total,
--   SUM(CASE WHEN validated_at <= scheduled_date THEN 1 ELSE 0 END) AS on_time,
--   SUM(CASE WHEN validated_at > scheduled_date THEN 1 ELSE 0 END) AS late
-- FROM deliveries WHERE status='done';

-- 6. Stock moves by type per month
-- SELECT DATE_FORMAT(moved_at,'%Y-%m') AS month, move_type, COUNT(*) AS total
-- FROM stock_moves WHERE moved_at >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
-- GROUP BY month, move_type ORDER BY month;
