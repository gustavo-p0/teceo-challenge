import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import Page from '../../../commons/dtos/page.dto';
import OrderItem from '../order-items/order-items.model';
import OrderItemsService from '../order-items/order-items.service';
import { ListOrdersDTO } from './dtos/list-orders.dto';
import ListOrdersFilter from './dtos/list-orders.filter';
import Order from './orders.model';

@Injectable()
export default class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly repository: Repository<Order>,

    private readonly orderItemsService: OrderItemsService,
  ) {}

  createQueryBuilder(alias: string): SelectQueryBuilder<Order> {
    return this.repository.createQueryBuilder(alias);
  }

  async list(filter: ListOrdersFilter): Promise<Page<ListOrdersDTO>> {
    const queryBuilder = this.createQueryBuilder('order')
      .leftJoinAndSelect('order.customer', 'customer')
      .orderBy('order.id', 'ASC');

    filter.createWhere(queryBuilder);
    filter.paginate(queryBuilder);

    const [orders, count] = await queryBuilder.getManyAndCount();
    const ordersWithTotals = await this.getOrdersWithTotals(orders);

    return Page.of(ordersWithTotals, count);
  }

  private async getOrdersWithTotals(orders: Order[]): Promise<ListOrdersDTO[]> {
    const ordersWithTotals: ListOrdersDTO[] = [];

    const itemsByOrder = new Map<string, OrderItem[]>();
    if (orders.length > 0) {
      const allItems = await this.orderItemsService
        .createQueryBuilder('orderItem')
        .leftJoin('orderItem.order', 'order')
        .addSelect('order.id')
        .leftJoinAndSelect('orderItem.sku', 'sku')
        .leftJoinAndSelect('sku.productColor', 'productColor')
        .where('order.id IN (:...orderIds)', { orderIds: orders.map((order) => order.id) })
        .getMany();
      for (const item of allItems) {
        const items = itemsByOrder.get(item.order.id) ?? [];
        items.push(item);
        itemsByOrder.set(item.order.id, items);
      }
    }

    for (const order of orders) {
      const orderItems = itemsByOrder.get(order.id) ?? [];

      let totalValue = 0;
      orderItems.forEach((orderItem) => {
        totalValue += orderItem.sku.price * orderItem.quantity;
      });

      let totalQuantity = 0;
      orderItems.forEach((orderItem) => {
        totalQuantity += Number(orderItem.quantity);
      });

      const orderProductColorIds = new Set<string>();
      orderItems.forEach((orderItem) => {
        if (orderItem.sku) {
          orderProductColorIds.add(orderItem.sku.productColor.id);
        }
      });
      const totalProductColors = orderProductColorIds.size;

      const averageValuePerUnit = totalQuantity
        ? parseFloat((totalValue / totalQuantity).toFixed(2))
        : 0;
      const averageValuePerProductColor = totalProductColors
        ? parseFloat((totalValue / totalProductColors).toFixed(2))
        : 0;

      ordersWithTotals.push({
        id: order.id,
        status: order.status,
        customer: order.customer,
        totalValue,
        totalQuantity,
        totalProductColors,
        averageValuePerUnit,
        averageValuePerProductColor,
      });
    }

    return ordersWithTotals;
  }

  async update(orderId: string, order: Partial<Order>) {
    await this.repository.update(orderId, order);
  }

  async batchUpdate(orderIds: string[], order: Partial<Order>): Promise<void> {
    if (orderIds.length === 0) {
      return;
    }
    await this.repository.update(orderIds, order);
  }
}
