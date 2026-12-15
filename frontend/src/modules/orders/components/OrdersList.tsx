import {
  CircularProgress,
  Grid,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { useWindowVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import useInfiniteScroll from '../../../hooks/useInfiniteScroll';
import useOrdersList from '../hooks/useOrdersList';
import { OrderDTO } from '../interfaces/order.dto';
import type { ListItem } from '../interfaces/orders-list-item.interface';
import OrdersListItem from './OrdersListItem';

const OrdersList = () => {
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    status,
    onChangeStatus,
    toggleOrderId,
    selectedOrderIds,
  } = useOrdersList();

  const itemCache = useRef(new Map<string, { dto: OrderDTO; item: ListItem }>());
  const items = useMemo(() => {
    const next = new Map<string, { dto: OrderDTO; item: ListItem }>();
    const list = (data?.pages.flatMap((page) => page.data) || []).map(dto => {
      const cached = itemCache.current.get(dto.id);
      const item = cached?.dto === dto ? cached.item : OrderDTO.toListItem(dto);
      next.set(dto.id, { dto, item });
      return item;
    });
    itemCache.current = next;
    return list;
  }, [data?.pages]);

  const loaderRef = useInfiniteScroll(
    fetchNextPage,
    !!hasNextPage,
    isFetchingNextPage
  );

  const tableRef = useRef<HTMLDivElement>(null);
  const [scrollMargin, setScrollMargin] = useState(0);
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!table) {
      return;
    }
    const update = () => {
      const header = table.querySelector('thead')?.getBoundingClientRect().height ?? 0;
      setScrollMargin(table.getBoundingClientRect().top + window.scrollY + header);
    };
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [status]);

  const virtualizer = useWindowVirtualizer({
    count: items.length,
    estimateSize: () => 53,
    overscan: 10,
    scrollMargin,
    getItemKey: index => items[index]?.id ?? index,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const paddingTop = virtualRows.length ? virtualRows[0].start - scrollMargin : 0;
  const paddingBottom = virtualRows.length
    ? virtualizer.getTotalSize() -
      (virtualRows[virtualRows.length - 1].end - scrollMargin)
    : 0;

  if (status === 'pending') {
    return (
      <Grid container spacing={1}>
        {new Array(16).fill(1).map((_, index: number) => (
          <Grid size={12} key={index}>
            <Skeleton variant="rounded" width="100%" height={30} />
          </Grid>
        ))}
      </Grid>
    );
  }

  if (status === 'error') {
    return <p>error</p>;
  }

  return (
    <>
      <TableContainer component={Paper} variant="outlined" ref={tableRef}>
        <Table size="small" aria-label="orders list">
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox" />
              <TableCell variant="head">
                <Typography>cliente</Typography>
              </TableCell>
              <TableCell variant="head">
                <Typography>e-mail</Typography>
              </TableCell>
              <TableCell variant="head" align="right">
                <Typography>quantidade de produto-cor</Typography>
              </TableCell>
              <TableCell variant="head" align="right">
                <Typography>peças</Typography>
              </TableCell>
              <TableCell variant="head" align="right">
                <Typography>total</Typography>
              </TableCell>
              <TableCell variant="head" align="right">
                <Typography>valor médio por produto-cor</Typography>
              </TableCell>
              <TableCell variant="head" align="right">
                <Typography>valor médio por peça</Typography>
              </TableCell>
              <TableCell variant="head">
                <Typography>status</Typography>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {paddingTop > 0 && (
              <TableRow style={{ height: paddingTop }}>
                <TableCell colSpan={9} style={{ border: 0, padding: 0 }} />
              </TableRow>
            )}
            {virtualRows.map(({ index, key }) => {
              const item = items[index];
              if (!item) {
                return null;
              }
              return (
                <OrdersListItem
                  key={key}
                  ref={virtualizer.measureElement}
                  data-index={index}
                  item={item}
                  onToggle={toggleOrderId}
                  isToggled={selectedOrderIds.includes(item.id)}
                  onChangeStatus={onChangeStatus}
                />
              );
            })}
            {paddingBottom > 0 && (
              <TableRow style={{ height: paddingBottom }}>
                <TableCell colSpan={9} style={{ border: 0, padding: 0 }} />
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <div ref={loaderRef} style={{ height: 1 }} />

      {isFetchingNextPage && (
        <Stack alignItems="center" padding={2} paddingTop={1}>
          <CircularProgress size="24px" />
        </Stack>
      )}
    </>
  );
};

export default OrdersList;
