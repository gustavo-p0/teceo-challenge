import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { useApplicationContext } from '../../global/contexts/ApplicationContext';
import type { PageDTO } from '../../../interfaces/page.interface';
import type { OrderStatus } from '../enums/orderStatus.enum';
import type { OrderDTO } from '../interfaces/order.dto';
import ordersRepository from '../repositories/orders.repository';

const useOrdersList = () => {
  const queryClient = useQueryClient();

  const { search, handleLoadingStatus } = useApplicationContext();
  const queryKey = ['orders', search];

  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  const infiniteQuery = useInfiniteQuery({
    queryKey,
    queryFn: async ({ pageParam }) => {
      return handleLoadingStatus<PageDTO<OrderDTO>>({
        disabled: !search?.length,
        requestFn: async () => {
          const response = await ordersRepository().getOrders(
            pageParam,
            search
          );
          return response.data;
        },
      });
    },
    getNextPageParam: (lastPage, pages) => {
      if (!lastPage.data.length) {
        return undefined;
      }
      const loaded = pages.reduce((sum, page) => sum + page.data.length, 0);
      return loaded < lastPage.count ? pages.length : undefined;
    },
    initialPageParam: 0,
  });

  const selectedRef = useRef(selectedOrderIds);
  selectedRef.current = selectedOrderIds;

  const onChangeStatus = useCallback(
    async (newStatus: OrderStatus, orderId: string) => {
      const selected = selectedRef.current;
      const isMassAction = selected.includes(orderId);

      const orderIds = isMassAction ? selected : [orderId];
      const key = ['orders', search];

      queryClient.setQueryData<{ pages: PageDTO<OrderDTO>[] }>(key, oldData => {
        if (!oldData) {
          return oldData;
        }

        return {
          ...oldData,
          pages: oldData?.pages?.map(page => ({
            ...page,
            data: page.data.map(order =>
              orderIds.includes(order.id)
                ? { ...order, status: newStatus }
                : order
            ),
          })),
        };
      });

      try {
        if (isMassAction) {
          await ordersRepository().updateBatchOrderStatus(selected, newStatus);
        } else {
          await ordersRepository().updateOrderStatus(orderId, newStatus);
        }
      } catch (err) {
        queryClient.invalidateQueries({ queryKey: key });
        console.error('Failed to update order status:', err);
      }

      const updated = new Set(orderIds);
      setSelectedOrderIds(prev => prev.filter(id => !updated.has(id)));
    },
    [queryClient, search]
  );

  const toggleOrderId = useCallback((orderId: string) => {
    setSelectedOrderIds(prev =>
      prev.includes(orderId)
        ? prev.filter(id => id !== orderId)
        : [...prev, orderId]
    );
  }, []);

  return { ...infiniteQuery, onChangeStatus, toggleOrderId, selectedOrderIds };
};

export default useOrdersList;
