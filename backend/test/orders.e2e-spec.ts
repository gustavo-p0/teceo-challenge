import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module';

jest.setTimeout(120_000);

const hex = randomUUID().slice(0, 8);
const tag = `t102-${hex}`;
const id = (n: number) => `${hex}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ids = {
  customer: id(1),
  product: id(2),
  color: id(3),
  sizes: [id(4), id(5), id(6), id(7)],
  pcA: id(8),
  pcB: id(9),
  skus: [id(10), id(11), id(12), id(13), id(14)],
  orders: [id(21), id(22), id(23)],
};

describe('GET /orders (T102)', () => {
  let app: INestApplication;
  let db: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    await db.query(`INSERT INTO customers (id, name, email) VALUES ($1, 'Sintético', $2)`, [
      ids.customer,
      `${tag}@t102.test`,
    ]);
    await db.query(
      `INSERT INTO products (id, code, name, description) VALUES ($1, $2, $2, 'sintético')`,
      [ids.product, tag],
    );
    await db.query(`INSERT INTO colors (id, code, name, hex_code) VALUES ($1, $2, $2, '#000000')`, [
      ids.color,
      tag,
    ]);
    for (const [index, size] of ids.sizes.entries()) {
      await db.query(`INSERT INTO product_sizes (id, product_id, name) VALUES ($1, $2, $3)`, [
        size,
        ids.product,
        `T${index}`,
      ]);
    }
    for (const pc of [ids.pcA, ids.pcB]) {
      await db.query(`INSERT INTO product_colors (id, product_id, color_id) VALUES ($1, $2, $3)`, [
        pc,
        ids.product,
        ids.color,
      ]);
    }
    const skus: [string, string, string, string][] = [
      [ids.skus[0], ids.pcA, ids.sizes[0], '0.10'],
      [ids.skus[1], ids.pcA, ids.sizes[1], '0.20'],
      [ids.skus[2], ids.pcA, ids.sizes[2], '0.30'],
      [ids.skus[3], ids.pcA, ids.sizes[3], '0.02'],
      [ids.skus[4], ids.pcB, ids.sizes[0], '1.005'],
    ];
    for (const [sku, pc, size, price] of skus) {
      await db.query(
        `INSERT INTO skus (id, product_color_id, product_size_id, price) VALUES ($1, $2, $3, $4)`,
        [sku, pc, size, price],
      );
    }
    for (const order of ids.orders) {
      await db.query(`INSERT INTO orders (id, customer_id, status) VALUES ($1, $2, 'DRAFT')`, [
        order,
        ids.customer,
      ]);
    }
    const items: [string, string, number][] = [
      [ids.orders[0], ids.skus[0], 1],
      [ids.orders[0], ids.skus[1], 1],
      [ids.orders[0], ids.skus[2], 1],
      [ids.orders[0], ids.skus[3], 1],
      [ids.orders[2], ids.skus[0], 3],
      [ids.orders[2], ids.skus[4], 2],
    ];
    for (const [order, sku, quantity] of items) {
      await db.query(`INSERT INTO order_items (sku_id, order_id, quantity) VALUES ($1, $2, $3)`, [
        sku,
        order,
        quantity,
      ]);
    }
  });

  afterAll(async () => {
    if (db) {
      await db.query(`DELETE FROM order_items WHERE order_id = ANY($1)`, [ids.orders]);
      await db.query(`DELETE FROM orders WHERE id = ANY($1)`, [ids.orders]);
      await db.query(`DELETE FROM skus WHERE id = ANY($1)`, [ids.skus]);
      await db.query(`DELETE FROM product_colors WHERE id = ANY($1)`, [[ids.pcA, ids.pcB]]);
      await db.query(`DELETE FROM product_sizes WHERE product_id = $1`, [ids.product]);
      await db.query(`DELETE FROM colors WHERE id = $1`, [ids.color]);
      await db.query(`DELETE FROM products WHERE id = $1`, [ids.product]);
      await db.query(`DELETE FROM customers WHERE id = $1`, [ids.customer]);
    }
    await app?.close();
  });

  const read = async (limit: number) => {
    const captured: string[] = [];
    const log = db.logger.logQuery.bind(db.logger);
    db.logger.logQuery = (sql: string) => {
      captured.push(sql);
    };
    try {
      const { body } = await request(app.getHttpServer())
        .get('/orders')
        .query({ skip: 0, limit, customerNameOrEmail: tag })
        .expect(200);
      return { body, captured };
    } finally {
      db.logger.logQuery = log;
    }
  };

  it('preserva campos, ordem, totais e médias', async () => {
    const { body } = await read(3);
    expect(body.count).toBe(3);
    expect(body.data.map((o: { id: string }) => o.id)).toEqual(ids.orders);
    for (const order of body.data) {
      expect(Object.keys(order).sort()).toEqual([
        'averageValuePerProductColor',
        'averageValuePerUnit',
        'customer',
        'id',
        'status',
        'totalProductColors',
        'totalQuantity',
        'totalValue',
      ]);
    }
    const pick = (o: Record<string, number>) => [
      o.totalValue,
      o.totalQuantity,
      o.totalProductColors,
      o.averageValuePerUnit,
      o.averageValuePerProductColor,
    ];
    expect(pick(body.data[0])).toEqual([0.6200000000000001, 4, 1, 0.16, 0.62]);
    expect(pick(body.data[1])).toEqual([0, 0, 0, 0, 0]);
    expect(pick(body.data[2])).toEqual([0.1 * 3 + 1.005 * 2, 5, 2, 0.46, 1.15]);
  });

  it('mantém o número de comandos SQL independente do tamanho da página', async () => {
    const one = await read(1);
    const three = await read(3);
    expect(one.body.data).toHaveLength(1);
    expect(three.body.data).toHaveLength(3);
    expect(three.captured.length).toBe(one.captured.length);
    expect(three.captured.length).toBeLessThanOrEqual(5);
  });

  it('atualiza a seleção em um único comando', async () => {
    const captured: string[] = [];
    const log = db.logger.logQuery.bind(db.logger);
    db.logger.logQuery = (sql: string) => {
      captured.push(sql);
    };
    try {
      await request(app.getHttpServer())
        .patch('/orders')
        .send({ status: 'SENT', orderIds: ids.orders })
        .expect(200);
    } finally {
      db.logger.logQuery = log;
    }

    const updates = captured.filter((sql) => sql.trim().toUpperCase().startsWith('UPDATE'));
    expect(updates).toHaveLength(1);
    expect(updates[0]).toContain(' IN (');

    const rows = (await db.query(`SELECT status FROM orders WHERE id = ANY($1)`, [ids.orders])) as {
      status: string;
    }[];
    expect(rows.map((row) => row.status)).toEqual(['SENT', 'SENT', 'SENT']);
  });
});
