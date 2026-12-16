# 🛒 Distributed E-Commerce System (3-Shard Database)

> Proyek tugas mata kuliah **Komputasi Paralel dan Terdistribusi A**  
> Domain: **E-Commerce** | Database: **PostgreSQL 15 (3 Shard)** | Runtime: **Docker Compose + Node.js**

---

## 📑 Daftar Isi
1. [Deskripsi Proyek](#-deskripsi-proyek)
2. [Arsitektur & Strategi Fragmentasi](#-arsitektur--strategi-fragmentasi)
3. [Prasyarat & Instalasi Tools dari Awal](#-prasyarat--instalasi-tools-dari-awal)
4. [Menyiapkan Struktur Folder & File Proyek](#-menyiapkan-struktur-folder--file-proyek)
5. [Menjalankan Container dengan Docker Compose](#-menjalankan-container-dengan-docker-compose)
6. [Pengujian Endpoint API](#-pengujian-endpoint-api)
7. [Transaksi Lintas Shard (Saga)](#-transaksi-lintas-shard-saga)
8. [Pengujian Kegagalan Node & Analisis CAP/PACELC](#-pengujian-kegagalan-node--analisis-capec)
9. [Benchmark dengan Autocannon (1, 2, 3 Shard)](#-benchmark-dengan-autocannon-1-2-3-shard)
10. [Menghentikan & Membersihkan Container](#-menghentikan--membersihkan-container)

---

## 📌 Deskripsi Proyek
Aplikasi web e-commerce sederhana dengan **3 database shard PostgreSQL** terpisah yang berjalan di Docker. Backend Node.js (Express) melakukan routing query ke shard yang tepat, scatter-gather lintas shard, agregasi data, serta transaksi lintas shard dengan pola **Saga**.

**Fitur Utama:**
- ✅ 3 Shard PostgreSQL (`shard1`, `shard2`, `shard3`)
- ✅ Fragmentasi horizontal `customers` dengan hash modulo (`id % 3`)
- ✅ Query satu shard (`GET /customers/:id`)
- ✅ Scatter-gather + agregasi (`GET /customers`, `GET /products`)
- ✅ Transaksi lintas shard dengan Saga + kompensasi otomatis (`POST /orders`)
- ✅ Uji kegagalan node & analisis CAP/PACELC
- ✅ Benchmark `autocannon` (1, 2, 3 shard)

---

## 🏗️ Arsitektur & Strategi Fragmentasi

| Tabel | Strategi | Aturan Penempatan |
| :--- | :--- | :--- |
| `customers` | Horizontal Sharding (Hash Modulo) | `id % 3` → Shard 1 (0), Shard 2 (1), Shard 3 (2) |
| `orders` | Co-located dengan customer | Disimpan di shard yang sama dengan `customer_id` |
| `products` | Alokasi manual per-shard | Shard 1: 101–102, Shard 2: 103–104, Shard 3: 105–106 |

**Alasan:** `customers` & `orders` paling sering di-query berdasarkan ID → hash modulo distribusi merata. `products` jumlah sedikit & sering scatter-gather → penempatan manual memudahkan validasi transaksi lintas shard.

---

## ⚙️ Prasyarat & Instalasi Tools dari Awal

### 1. Install Node.js
1. Buka https://nodejs.org → unduh versi **LTS**.
2. Jalankan installer **Windows Installer (.msi)** → Next sampai Finish.
3. Cek di **Command Prompt (CMD)**:

Contoh output: `v26.15.0` dan `11.x.x`.

### 2. Install Docker Desktop
1. Buka https://www.docker.com/products/docker-desktop/ → unduh **Docker Desktop for Windows (AMD64)**.
2. Jalankan installer. Saat konfigurasi, pilih:
- **Per-user installation (Recommended)**
- **Use WSL 2 instead of Hyper-V**
3. Setelah selesai, buka Docker Desktop dan tunggu sampai status **Engine running** (hijau).
4. **(Sangat disarankan)** Pindahkan lokasi data Docker ke Drive D agar Drive C tidak penuh:
- Buat folder `D:\DockerData`
- Docker Desktop → **Settings** → **VM resources** → ubah **Disk image location** ke `D:\DockerData` → **Apply & Restart Engine**
5. Cek di CMD:

Contoh output: `Docker version 28.x.x` dan `Docker Compose version v5.8.1`.

---

## 📁 Menyiapkan Struktur Folder & File Proyek

Buat folder di Drive D:
```text
D:\Kuliah\distributed-ecommerce\
├── app\
└── init-db\

Menjalankan Container dengan Docker Compose
Buka terminal (CMD / PowerShell / VS Code Terminal) di folder D:\Kuliah\distributed-ecommerce.

Jalankan:docker compose up -d --build

Cek container berjalan:docker compose ps

Harus muncul 4 container berstatus Up:

Container	Image	Port
shard1	postgres:15-alpine	5431
shard2	postgres:15-alpine	5432
shard3	postgres:15-alpine	5433
ecommerce_app	distributed-ecommerce-app	3000

Cek kesehatan sistem: curl.exe http://localhost:3000/health
Pastikan ketiga shard berstatus "UP"
engujian Endpoint API

1. Query Satu Shard
curl.exe http://localhost:3000/customers/7
ID 7 → 7 % 3 = 1 → diambil dari Shard 2 (Agus Wijaya).

2. Scatter-Gather Semua Customer: curl.exe http://localhost:3000/customers
Mengambil data dari semua shard aktif, total 9 customer dengan field _shard.

3. Scatter-Gather + Agregasi Produk: curl.exe http://localhost:3000/products
Menghitung totalStock dan rataRataHarga dari semua produk di seluruh shard.

🔄 Transaksi Lintas Shard (Saga)
Skenario: Customer ID 1 (Shard 2) membeli Produk ID 105 (Shard 3) sebanyak 2.
$body = @{
    customer_id = 1
    product_id  = 105
    quantity    = 2
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:3000/orders" -Method Post -ContentType "application/json" -Body $body | ConvertTo-Json -Depth 10
Output yang diharapkan:{
  "message": "Transaksi lintas shard berhasil (Saga Selesai)",
  "orderId": 1797398771,
  "totalPrice": 700000,
  "sagaLog": [
    { "step": "Cek Customer", "shard": 2, "status": "OK" },
    { "step": "Kurangi Stok Produk", "shard": 3, "status": "OK" },
    { "step": "Buat Order", "shard": 2, "status": "OK" }
  ]
}
ika salah satu langkah gagal, Saga menjalankan kompensasi (mengembalikan stok) dan mengembalikan status FAILED tanpa meninggalkan data setengah jadi.

💥 Pengujian Kegagalan Node & Analisis CAP/PACELC
Langkah Pengujian

Matikan Shard 3:docker stop shard3

Cek Health:
curl.exe http://localhost:3000/health
→ Shard 3 berstatus DOWN.

Query ke Shard Mati (Customer ID 2 → Shard 3): curl.exe http://localhost:3000/customers/2
→ Error getaddrinfo ENOTFOUND shard3.

Scatter-Gather saat Shard Mati:curl.exe http://localhost:3000/customers
→ Mengembalikan 6 customer + field errors untuk Shard 3 (partial availability).

Transaksi Lintas Shard saat Shard Mati: $body = @{ customer_id = 1; product_id = 105; quantity = 1 } | ConvertTo-Json
Invoke-RestMethod -Uri "http://localhost:3000/orders" -Method Post -ContentType "application/json" -Body $body
→ Gagal total, kompensasi Saga dijalankan (konsistensi terjaga).

Recovery:docker start shard3
→ Cek health lagi, semua shard kembali UP.

nalisis CAP/PACELC
CAP: Sistem memilih AP (Available & Partition Tolerant) pada operasi baca scatter-gather — data tetap dikembalikan meski salah satu shard mati (partial result). Pada operasi tulis lintas shard, sistem menjaga konsistensi dengan gagal dan rollback.

PACELC: Saat tidak ada partisi (E), sistem menukar sedikit latency (L) demi consistency (C) pada transaksi Saga.

⚡ Benchmark dengan Autocannon (1, 2, 3 Shard)
Kondisi 3 Shard Aktif
Pastikan docker-compose.yml berisi ACTIVE_SHARDS=3, lalu:docker compose up -d app

Jalankan benchmark (di PowerShell gunakan cmd /c):
cmd /c npx autocannon -c 20 -d 15 http://localhost:3000/customers/7
cmd /c npx autocannon -c 20 -d 15 http://localhost:3000/customers
cmd /c npx autocannon -c 20 -d 15 http://localhost:3000/products

Perbandingan 1 Shard & 2 Shard
Ubah nilai ACTIVE_SHARDS di docker-compose.yml:

Konfigurasi	Nilai ACTIVE_SHARDS
1 Shard	1
2 Shard	2
3 Shard	3

Setelah diubah, jalankan:
docker compose up -d app
Lalu ulangi 3 perintah benchmark di atas.
Catat hasil: Req/Sec (Avg), Latency Avg (ms), dan Latency p99 (ms) untuk tiap skenario, lalu bandingkan.

🧹 Menghentikan & Membersihkan Container
Perintah	Fungsi
docker compose stop	Menghentikan container tanpa menghapus data
docker compose down	Menghapus container & network (volume tetap)
docker compose down -v	Reset total: hapus volume & data, inisialisasi ulang SQL
docker compose up -d	Menjalankan ulang container dari awal

📁 Catatan Tambahan
Semua script inisialisasi database berada di folder init-db/.
Kode backend berada di app/server.js.
Pastikan port 3000, 5431, 5432, 5433 tidak terpakai aplikasi lain.