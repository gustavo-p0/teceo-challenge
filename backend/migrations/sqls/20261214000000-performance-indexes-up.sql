-- Busca dos itens de uma página de pedidos (T102/T111).
CREATE INDEX IF NOT EXISTS idx_order_items_order_id
  ON order_items (order_id);

-- Ordenação do catálogo por nome do produto e paginação lateral (T101).
CREATE INDEX IF NOT EXISTS idx_products_name_id
  ON products (name, id);

CREATE INDEX IF NOT EXISTS idx_product_colors_product_id_id
  ON product_colors (product_id, id);
