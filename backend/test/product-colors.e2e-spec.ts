import { randomUUID } from 'node:crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from './../src/app.module';

jest.setTimeout(120_000);

const hex = randomUUID().slice(0, 8);
const tag = `t101-${hex}`;
const id = (n: number) => `${hex}-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ids = {
  product: id(1),
  colorA: id(2),
  colorB: id(3),
  sizes: [id(4), id(5), id(6)],
  withoutSku: id(7),
  zero: id(8),
  several: id(9),
};

describe('GET /product-colors (T101)', () => {
  let app: INestApplication;
  let db: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get(DataSource);
    await db.query(
      `INSERT INTO products (id, code, name, description) VALUES ($1, $2, $3, 'sintético')`,
      [ids.product, `${tag}-code`, `AAA ${tag}`],
    );
    await db.query(
      `INSERT INTO colors (id, code, name, hex_code) VALUES ($1, $3, 'Zinco', '#111111'), ($2, $4, 'azul', '#222222')`,
      [ids.colorA, ids.colorB, `${tag}-a`, `${tag}-b`],
    );
    for (const [index, size] of ids.sizes.entries()) {
      await db.query(`INSERT INTO product_sizes (id, product_id, name) VALUES ($1, $2, $3)`, [
        size,
        ids.product,
        `T${index}`,
      ]);
    }
    await db.query(
      `INSERT INTO product_colors (id, product_id, color_id) VALUES ($1, $4, $5), ($2, $4, $6), ($3, $4, $5)`,
      [ids.withoutSku, ids.zero, ids.several, ids.product, ids.colorA, ids.colorB],
    );
    const [small, medium, large] = ids.sizes;
    const skus: [string, string, string][] = [
      [ids.zero, small, '0'],
      [ids.several, small, '12.34'],
      [ids.several, medium, '5.5'],
      [ids.several, large, '7'],
    ];
    for (const [productColor, size, price] of skus) {
      await db.query(
        `INSERT INTO skus (product_color_id, product_size_id, price) VALUES ($1, $2, $3)`,
        [productColor, size, price],
      );
    }
  });

  afterAll(async () => {
    if (db) {
      await db.query(`DELETE FROM skus WHERE product_color_id = ANY($1)`, [
        [ids.withoutSku, ids.zero, ids.several],
      ]);
      await db.query(`DELETE FROM product_colors WHERE product_id = $1`, [ids.product]);
      await db.query(`DELETE FROM product_sizes WHERE product_id = $1`, [ids.product]);
      await db.query(`DELETE FROM colors WHERE id = ANY($1)`, [[ids.colorA, ids.colorB]]);
      await db.query(`DELETE FROM products WHERE id = $1`, [ids.product]);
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
        .get('/product-colors')
        .query({ skip: 0, limit, productCodeOrName: tag })
        .expect(200);
      return { body, captured };
    } finally {
      db.logger.logQuery = log;
    }
  };

  it('preserva campos, ordem, cor e menor preço', async () => {
    const { body } = await read(3);
    expect(body.count).toBe(3);
    expect(body.data.map((item: { id: string }) => item.id)).toEqual([
      ids.withoutSku,
      ids.zero,
      ids.several,
    ]);
    for (const item of body.data) {
      expect(Object.keys(item).sort()).toEqual([
        'color',
        'createdAt',
        'id',
        'price',
        'product',
        'updatedAt',
      ]);
      expect(item.product.id).toBe(ids.product);
    }
    expect(body.data.map((item: { color: { id: string } }) => item.color.id)).toEqual([
      ids.colorA,
      ids.colorB,
      ids.colorA,
    ]);
    expect(body.data.map((item: { price: unknown }) => item.price)).toEqual([null, 0, 5.5]);
  });

  it('informa o total exato, com e sem filtro', async () => {
    const { body } = await request(app.getHttpServer())
      .get('/product-colors')
      .query({ skip: 0, limit: 1 })
      .expect(200);
    const [{ total }] = await db.query('SELECT count(*)::int AS total FROM product_colors');
    expect(body.count).toBe(total);
    const filtered = await read(1);
    expect(filtered.body.count).toBe(3);
    const none = await request(app.getHttpServer())
      .get('/product-colors')
      .query({ skip: 0, limit: 10, productCodeOrName: `${tag}-sem-resultado` })
      .expect(200);
    expect(none.body).toEqual({ data: [], count: 0 });
  });

  it('mantém o número de comandos SQL independente do tamanho da página', async () => {
    const one = await read(1);
    const three = await read(3);
    expect(one.body.data).toHaveLength(1);
    expect(three.body.data).toHaveLength(3);
    expect(three.captured.length).toBe(one.captured.length);
    expect(three.captured.length).toBeLessThanOrEqual(5);
  });
});
