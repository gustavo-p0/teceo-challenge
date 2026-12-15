const formatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const useMoney = () => {
  const format = (price: number) => formatter.format(price);

  return {
    format,
  };
};

export default useMoney;
