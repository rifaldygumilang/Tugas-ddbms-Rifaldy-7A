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

-- Data contoh untuk shard 2 (customer id sisa 1 -> 1,4,7)
INSERT INTO customers VALUES 
(1, 'Budi Santoso', 'budi@email.com', 'Jakarta'),
(4, 'Dewi Lestari', 'dewi@email.com', 'Bandung'),
(7, 'Agus Wijaya', 'agus@email.com', 'Surabaya');

INSERT INTO products VALUES 
(103, 'Keyboard Mechanical', 450000.00, 30),
(104, 'Monitor 24 Inch', 1800000.00, 15);

INSERT INTO orders VALUES 
(3, 2, 103, 1, 450000.00, 'completed'),
(4, 5, 104, 1, 1800000.00, 'pending');