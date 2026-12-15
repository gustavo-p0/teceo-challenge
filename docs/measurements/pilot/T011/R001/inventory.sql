SELECT jsonb_pretty(jsonb_build_object(
  'rows', jsonb_build_object(
    'colors', (SELECT count(*) FROM colors),
    'customers', (SELECT count(*) FROM customers),
    'migrations', (SELECT count(*) FROM migrations),
    'order_items', (SELECT count(*) FROM order_items),
    'orders', (SELECT count(*) FROM orders),
    'product_colors', (SELECT count(*) FROM product_colors),
    'product_sizes', (SELECT count(*) FROM product_sizes),
    'products', (SELECT count(*) FROM products),
    'skus', (SELECT count(*) FROM skus)
  ),
  'indexes', (SELECT jsonb_agg(indexdef ORDER BY indexname)
              FROM pg_indexes WHERE schemaname = 'public')
));
