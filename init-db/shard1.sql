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

-- Data contoh untuk shard 1 (customer id kelipatan 3 -> 3,6,9)
INSERT INTO customers VALUES 
(3, 'Rifaldy Gumilang', 'rifaldy@email.com', 'Medan'),
(6, 'Rininta dwi', 'rininta@email.com', 'Makassar'),
(9, 'anjar rijandi', 'anjar@email.com', 'Denpasar');

INSERT INTO products VALUES 
(101, 'Laptop ASUS', 7500000.00, 10),
(102, 'Mouse Logitech', 150000.00, 50);

INSERT INTO orders VALUES 
(1, 1, 101, 1, 7500000.00, 'completed'),
(2, 4, 102, 2, 300000.00, 'pending');