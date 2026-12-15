SELECT i.order_id, i.quantity, s.price, s.product_color_id
FROM order_items i
JOIN skus s ON s.id = i.sku_id
WHERE i.order_id IN (SELECT id FROM orders ORDER BY id LIMIT 100)
ORDER BY i.ctid;
