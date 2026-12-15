import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import Page from '../../../commons/dtos/page.dto';
import Sku from '../skus/skus.model';
import { ListProductColorsDTO } from './dtos/list-product-colors.dto';
import ListProductColorsFilter from './dtos/list-product-colors.filter';
import ProductColor from './product-colors.model';

@Injectable()
export default class ProductColorsService {
  constructor(
    @InjectRepository(ProductColor)
    private readonly repository: Repository<ProductColor>,
  ) {}

  createQueryBuilder(): SelectQueryBuilder<ProductColor> {
    return this.repository.createQueryBuilder('productColor');
  }

  async list(filter: ListProductColorsFilter): Promise<Page<ListProductColorsDTO>> {
    const [productColors, total] = await Promise.all([this.page(filter), this.count(filter)]);
    const productColorsWithPrices = await this.getPricesForProductColors(productColors);
    return Page.of(productColorsWithPrices, total);
  }

  private async page(filter: ListProductColorsFilter): Promise<ProductColor[]> {
    if (!filter.limit) {
      const queryBuilder = this.createQueryBuilder()
        .leftJoinAndSelect('productColor.product', 'product')
        .leftJoinAndSelect('productColor.color', 'color')
        .orderBy('product.name', 'ASC')
        .addOrderBy('productColor.id', 'ASC');
      filter.paginate(queryBuilder);
      filter.createWhere(queryBuilder);
      return queryBuilder.getMany();
    }

    const skip = filter.skip ?? 0;
    const params: unknown[] = [skip + filter.limit, filter.limit, skip];
    let where = '';
    if (filter.productCodeOrName) {
      params.push(`%${filter.productCodeOrName}%`);
      where = 'AND (product.code ILIKE $4 OR product.name ILIKE $4)';
    }
    const rows = await this.repository.query(
      `SELECT productColor.id
         FROM products product
         CROSS JOIN LATERAL (
           SELECT pc.id
             FROM product_colors pc
            WHERE pc.product_id = product.id
            ORDER BY pc.id
            LIMIT $1
         ) productColor
        WHERE TRUE ${where}
        ORDER BY product.name, productColor.id
        LIMIT $2 OFFSET $3`,
      params,
    );
    const ids: string[] = rows.map((row: { id: string }) => row.id);
    if (ids.length === 0) {
      return [];
    }
    const found = await this.createQueryBuilder()
      .leftJoinAndSelect('productColor.product', 'product')
      .leftJoinAndSelect('productColor.color', 'color')
      .where('productColor.id IN (:...ids)', { ids })
      .getMany();
    const byId = new Map(found.map((productColor) => [productColor.id, productColor]));
    return ids.map((id) => byId.get(id)).filter((productColor): productColor is ProductColor => !!productColor);
  }

  private async count(filter: ListProductColorsFilter): Promise<number> {
    const queryBuilder = this.createQueryBuilder().select('COUNT(*)', 'total');
    if (filter.productCodeOrName) {
      queryBuilder.innerJoin('productColor.product', 'product');
      filter.createWhere(queryBuilder);
    }
    const row = await queryBuilder.getRawOne<{ total: string }>();
    return Number(row?.total ?? 0);
  }

  async getPricesForProductColors(productColors: ProductColor[]): Promise<ListProductColorsDTO[]> {
    if (productColors.length === 0) {
      return [];
    }
    const rows = await this.repository.manager
      .createQueryBuilder()
      .select('sku.product_color_id', 'productColorId')
      .addSelect('MIN(sku.price)', 'price')
      .from(Sku, 'sku')
      .where('sku.product_color_id IN (:...ids)', { ids: productColors.map((pc) => pc.id) })
      .groupBy('sku.product_color_id')
      .getRawMany<{ productColorId: string; price: string }>();
    const minPrices = new Map(rows.map((row) => [row.productColorId, Number(row.price)]));
    return productColors.map((productColor) => ({
      ...productColor,
      price: minPrices.get(productColor.id) ?? null,
    }));
  }
}
