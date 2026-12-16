const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

// Konfigurasi koneksi ke 3 shard
const shardUrls = [
  process.env.SHARD1_URL,
  process.env.SHARD2_URL,
  process.env.SHARD3_URL
];

const activeShards = parseInt(process.env.ACTIVE_SHARDS || '3', 10);

const pools = shardUrls.map((url, idx) => {
  return new Pool({ connectionString: url });
});

// Fungsi menentukan shard berdasarkan customer_id (hash modulo)
function getShardIndex(customerId) {
  return Math.abs(parseInt(customerId, 10)) % 3;
}

// HEALTH CHECK
app.get('/health', async (req, res) => {
  const status = [];
  for (let i = 0; i < activeShards; i++) {
    try {
      await pools[i].query('SELECT 1');
      status.push({ shard: i + 1, status: 'UP' });
    } catch (err) {
      status.push({ shard: i + 1, status: 'DOWN', error: err.message });
    }
  }
  res.json({ activeShards, shards: status });
});

// 1. QUERY SATU SHARD: GET /customers/:id
app.get('/customers/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const shardIdx = getShardIndex(id);
  
  if (shardIdx >= activeShards) {
    return res.status(503).json({ error: `Shard ${shardIdx + 1} tidak aktif` });
  }

  try {
    const result = await pools[shardIdx].query('SELECT * FROM customers WHERE id = $1', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Customer tidak ditemukan' });
    res.json({ shard: shardIdx + 1, data: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message, shard: shardIdx + 1 });
  }
});

// 2. SCATTER-GATHER: GET /customers
app.get('/customers', async (req, res) => {
  const promises = [];
  for (let i = 0; i < activeShards; i++) {
    promises.push(
      pools[i].query('SELECT * FROM customers')
        .then(r => r.rows.map(row => ({ ...row, _shard: i + 1 })))
        .catch(err => ({ error: err.message, shard: i + 1 }))
    );
  }

  const results = await Promise.all(promises);
  const allCustomers = [];
  const errors = [];

  results.forEach(r => {
    if (Array.isArray(r)) allCustomers.push(...r);
    else errors.push(r);
  });

  res.json({
    total: allCustomers.length,
    shardsQueried: activeShards,
    errors: errors.length > 0 ? errors : undefined,
    data: allCustomers
  });
});

// 3. SCATTER-GATHER + AGREGASI: GET /products
app.get('/products', async (req, res) => {
  const promises = [];
  for (let i = 0; i < activeShards; i++) {
    promises.push(
      pools[i].query('SELECT * FROM products')
        .then(r => r.rows.map(row => ({ ...row, _shard: i + 1 })))
        .catch(err => ({ error: err.message, shard: i + 1 }))
    );
  }

  const results = await Promise.all(promises);
  const allProducts = [];
  const errors = [];

  results.forEach(r => {
    if (Array.isArray(r)) allProducts.push(...r);
    else errors.push(r);
  });

  const totalStock = allProducts.reduce((sum, p) => sum + (p.stock || 0), 0);
  const avgPrice = allProducts.length > 0
    ? allProducts.reduce((sum, p) => sum + parseFloat(p.price || 0), 0) / allProducts.length
    : 0;

  res.json({
    totalProducts: allProducts.length,
    agregasi: {
      totalStock,
      rataRataHarga: Number(avgPrice.toFixed(2))
    },
    errors: errors.length > 0 ? errors : undefined,
    data: allProducts
  });
});

// 4. TRANSAKSI LINTAS SHARD (SAGA Pattern)
app.post('/orders', async (req, res) => {
  const { customer_id, product_id, quantity } = req.body;
  if (!customer_id || !product_id || !quantity) {
    return res.status(400).json({ error: 'customer_id, product_id, quantity wajib diisi' });
  }

  const custShardIdx = getShardIndex(customer_id);
  if (custShardIdx >= activeShards) {
    return res.status(503).json({ error: 'Shard customer tidak aktif (Partial Availability)' });
  }

  const sagaLog = [];
  let productBackup = null;
  let prodShardIdx = -1;

  try {
    // Step 1: Cek customer di shard asal
    const custRes = await pools[custShardIdx].query('SELECT * FROM customers WHERE id = $1', [customer_id]);
    if (custRes.rows.length === 0) throw new Error('Customer tidak ditemukan');
    sagaLog.push({ step: 'Cek Customer', shard: custShardIdx + 1, status: 'OK' });

    // Step 2: Cari produk ke semua shard aktif (karena produk tersebar manual per shard)
    for (let i = 0; i < activeShards; i++) {
      const r = await pools[i].query('SELECT * FROM products WHERE id = $1', [product_id]);
      if (r.rows.length > 0) {
        prodShardIdx = i;
        productBackup = r.rows[0];
        break;
      }
    }

    if (prodShardIdx === -1 || !productBackup) throw new Error('Produk tidak ditemukan di shard manapun');
    if (productBackup.stock < quantity) throw new Error('Stok tidak cukup');

    await pools[prodShardIdx].query('UPDATE products SET stock = stock - $1 WHERE id = $2', [quantity, product_id]);
    sagaLog.push({ step: 'Kurangi Stok Produk', shard: prodShardIdx + 1, status: 'OK' });

    // Step 3: Insert order ke shard customer
    const totalPrice = parseFloat(productBackup.price) * quantity;
    const orderId = Math.floor(Date.now() / 1000); // 
    await pools[custShardIdx].query(
      'INSERT INTO orders (id, customer_id, product_id, quantity, total_price, status) VALUES ($1,$2,$3,$4,$5,$6)',
      [orderId, customer_id, product_id, quantity, totalPrice, 'completed']
    );
    sagaLog.push({ step: 'Buat Order', shard: custShardIdx + 1, status: 'OK' });

    res.json({
      message: 'Transaksi lintas shard berhasil (Saga Selesai)',
      orderId,
      totalPrice,
      sagaLog
    });

  } catch (err) {
    // KOMPENSASI SAGA
    sagaLog.push({ step: 'Error', message: err.message, status: 'FAILED' });

    if (productBackup && prodShardIdx !== -1) {
      try {
        await pools[prodShardIdx].query('UPDATE products SET stock = stock + $1 WHERE id = $2', [quantity, product_id]);
        sagaLog.push({ step: 'Kompensasi: Kembalikan Stok', shard: prodShardIdx + 1, status: 'ROLLBACK_OK' });
      } catch (compErr) {
        sagaLog.push({ step: 'Kompensasi Gagal', error: compErr.message });
      }
    }

    res.status(500).json({
      error: 'Transaksi gagal, dilakukan kompensasi Saga',
      detail: err.message,
      sagaLog
    });
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server berjalan di port ${PORT} dengan ${activeShards} shard aktif`);
});