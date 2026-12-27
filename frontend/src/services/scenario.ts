export function scenario([accounts, reachable, adoption, price, variable, fixed]: number[]) {
  if ([accounts, reachable, adoption, price, variable, fixed].some(n => !Number.isFinite(n) || n < 0)
    || reachable > 100 || adoption > 100) throw new RangeError('Invalid scenario');
  const tam = accounts * price * 12;
  const sam = tam * reachable / 100;
  const customers = Math.floor(accounts * reachable * adoption / 10000);
  const margin = price - variable;
  return { tam, sam, som: customers * price * 12, customers,
    monthly: customers * margin - fixed,
    breakEven: margin > 0 ? Math.ceil(fixed / margin) : null };
}

export function economics(inputs: number[]) {
  const {customers, som, monthly} = scenario(inputs);
  const [, , , price, variable, , spend, newCustomers, churn, cash] = inputs;
  const net = monthly - spend;
  return {
    mrr: customers * price, arr: som, net,
    margin: price > 0 && customers ? (price - variable) / price * 100 : null,
    cac: newCustomers > 0 ? spend / newCustomers : null,
    ltv: churn > 0 ? (price - variable) * 100 / churn : null,
    runway: net < 0 ? cash / -net : null,
  };
}
