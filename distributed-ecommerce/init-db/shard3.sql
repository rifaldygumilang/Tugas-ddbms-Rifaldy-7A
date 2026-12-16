CREATE TABLE customers (
    id INT PRIMARY KEY,
    name VARCHAR(100),
    email VARCHAR(100),
    region VARCHAR(50)
);

CREATE TABLE products (
    id INT PRIMARY KEY,
    name VARCHAR(100),
    price DECIMAL(10,2),
    stock INT
);

CREATE TABLE orders (
    id INT PRIMARY KEY,
    customer_id INT,
    product_id INT,
    quantity INT,
    total_price DECIMAL(10,2),
    status VARCHAR(20)
);

-- Data contoh untuk shard 3 (customer id sisa 2 -> 2,5,8)
INSERT INTO customers VALUES 
(2, 'Siti Rahma', 'siti@email.com', 'Jakarta'),
(5, 'Rudi Hartono', 'rudi@email.com', 'Semarang'),
(8, 'Eka Putri', 'eka@email.com', 'Yogyakarta');

INSERT INTO products VALUES 
(105, 'Headset Gaming', 350000.00, 25),
(106, 'Webcam HD', 250000.00, 20);

INSERT INTO orders VALUES 
(5, 3, 105, 1, 350000.00, 'completed'),
(6, 6, 106, 1, 250000.00, 'pending');