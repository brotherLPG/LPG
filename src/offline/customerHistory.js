const METHOD_LABELS = {
  cash: 'Cash',
  bank: 'Bank Transfer',
  cheque: 'Cheque',
  online: 'Online',
};

const SALE_STATUS_LABELS = {
  draft: 'Draft',
  confirmed: 'Confirmed',
  'partially-returned': 'Partially Returned',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

const PAYMENT_STATUS_LABELS = {
  unpaid: 'Unpaid',
  partial: 'Partial',
  paid: 'Paid',
  'refund-due': 'Refund Due',
  recorded: 'Recorded',
  pending: 'Pending',
  cleared: 'Cleared',
  cancelled: 'Cancelled',
};

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function paymentMethodLabel(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return METHOD_LABELS[text.toLowerCase()] || text;
}

export function salePaymentStatusLabel(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return PAYMENT_STATUS_LABELS[text.toLowerCase()] || text;
}

export function saleStatusLabel(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  return SALE_STATUS_LABELS[text.toLowerCase()] || text;
}

export function directionLabelFor(paymentType) {
  if (paymentType === 'receive') return 'Customer Receipt (Inward)';
  if (paymentType === 'refund') return 'Customer Refund (Outward)';
  if (paymentType === 'pay') return 'Supplier Payment (Outward)';
  return '';
}

export function dayKey(value) {
  const text = String(value || '');
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const date = new Date(text);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function businessDay(value, createdAt) {
  const time = Date.parse(value) || Date.parse(createdAt) || 0;
  if (!time || time < Date.UTC(2000, 0, 1)) return 0;
  const day = new Date(time);
  return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
}

function eventRank(type) {
  if (type === 'sale') return 0;
  if (type === 'return') return 1;
  if (type === 'refund') return 2;
  return 3;
}

function blank(value) {
  if (value == null || value === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
}

export function mergeRecords(primary, secondary) {
  const next = { ...(secondary || {}), ...(primary || {}) };
  for (const [key, value] of Object.entries(secondary || {})) {
    if (blank(next[key]) && !blank(value)) next[key] = value;
  }
  return next;
}

function invoiceNumbers(payment) {
  if (Array.isArray(payment.appliedToInvoices) && payment.appliedToInvoices.length) {
    return payment.appliedToInvoices.filter(Boolean);
  }
  const fromLines = (payment.allocations || []).map((line) => line.invoiceNumber || line.receiptNumber).filter(Boolean);
  if (fromLines.length) return fromLines;
  if (payment.appliedToInvoice) return String(payment.appliedToInvoice).split(',').map((item) => item.trim()).filter(Boolean);
  return [];
}

function accountForSale(sale, payments) {
  if (sale.accountName) return sale.accountName;
  const saleIds = new Set([sale._id, sale.localId].filter(Boolean).map(String));
  const payment = (payments || []).find((item) => {
    if (item.paymentType && item.paymentType !== 'receive') return false;
    return (item.allocations || []).some((line) => saleIds.has(String(line.saleId || '')) || line.invoiceNumber === sale.invoiceNumber);
  });
  return payment?.accountName || '';
}

export function presentCustomerSale(sale, payments = []) {
  const lineItems = (sale.lineItems || []).map((line) => ({
    ...line,
    itemName: line.itemName || line.itemDescription || '',
    quantity: Number(line.quantity) || 0,
  }));
  const itemQuantity = sale.itemQuantity != null
    ? Number(sale.itemQuantity) || 0
    : lineItems.reduce((sum, line) => sum + line.quantity, 0);
  const saleType = sale.saleType || sale.type || ((Number(sale.outstandingAmount) > 0) ? 'credit' : 'cash');
  const paymentStatus = sale.paymentStatus || (Number(sale.paidAmount) > 0 ? 'partial' : 'unpaid');
  const saleStatus = sale.saleStatus || 'confirmed';
  return {
    ...sale,
    lineItems,
    itemQuantity,
    items: sale.items != null && !Array.isArray(sale.items) ? sale.items : itemQuantity,
    discountAmount: roundMoney(sale.discountAmount || 0),
    paidAmount: roundMoney(sale.paidAmount || 0),
    returnedAmount: roundMoney(sale.returnedAmount || 0),
    totalAmount: roundMoney(sale.totalAmount ?? sale.amount ?? 0),
    accountName: accountForSale(sale, payments),
    saleType,
    type: saleType,
    saleTypeLabel: saleType === 'credit' ? 'Credit' : 'Cash',
    paymentStatus,
    paymentStatusLabel: salePaymentStatusLabel(paymentStatus),
    saleStatus,
    saleStatusLabel: saleStatusLabel(saleStatus),
    paymentTermDays: Number(sale.paymentTermDays) || 0,
  };
}

export function presentCustomerPayment(payment, balanceAfter) {
  const paymentType = payment.paymentType || 'receive';
  const direction = paymentType === 'receive' ? 'receive' : 'pay';
  const invoices = invoiceNumbers(payment);
  const method = paymentMethodLabel(payment.paymentMethodLabel || payment.paymentMethod);
  const status = payment.paymentStatus || 'recorded';
  return {
    ...payment,
    receiptNumber: payment.receiptNumber || payment.paymentNumber || '',
    paymentNumber: payment.paymentNumber || payment.receiptNumber || '',
    paymentType,
    paymentTypeLabel: payment.paymentTypeLabel || (paymentType === 'refund' ? 'Customer Refund' : paymentType === 'pay' ? 'Supplier Payment' : 'Customer Receipt'),
    direction,
    directionLabel: directionLabelFor(paymentType),
    paymentMethod: payment.paymentMethod || '',
    paymentMethodLabel: method,
    accountName: payment.accountName || '',
    referenceNumber: payment.referenceNumber || '',
    appliedToInvoices: invoices,
    appliedToInvoice: invoices.join(', '),
    paymentStatus: status,
    paymentStatusLabel: salePaymentStatusLabel(status) || 'Recorded',
    balanceAfter: balanceAfter == null ? roundMoney(payment.balanceAfter || 0) : roundMoney(balanceAfter),
  };
}

export function returnsForBalance(sales, payments, cachedReturns = []) {
  const covered = new Set((cachedReturns || []).map((item) => String(item.originalSaleId || '')).filter(Boolean));
  const extra = [];
  for (const sale of sales) {
    const returned = Number(sale.returnedAmount) || 0;
    if (returned <= 0 || covered.has(String(sale._id || ''))) continue;
    const refund = (payments || []).find((payment) => payment.paymentType === 'refund' && (payment.allocations || []).some((line) => (
      String(line.saleId || '') === String(sale._id || '') || line.invoiceNumber === sale.invoiceNumber
    )));
    extra.push({
      _id: `return-${sale._id}`,
      originalSaleId: sale._id,
      totalReturnAmount: returned,
      returnDate: refund?.paymentDate || sale.updatedAt || sale.invoiceDate,
      createdAt: refund?.createdAt || sale.updatedAt || sale.createdAt,
      refundPaymentId: refund?._id || null,
    });
  }
  return [...(cachedReturns || []), ...extra];
}

export function computeBalanceAfter(sales, payments, returns) {
  const linked = new Set((returns || []).map((item) => String(item.refundPaymentId || '')).filter(Boolean));
  const events = [];
  for (const sale of sales) {
    if (sale.saleStatus === 'cancelled' || sale.saleStatus === 'draft') continue;
    events.push({
      type: 'sale',
      at: businessDay(sale.invoiceDate, sale.createdAt),
      createdAt: sale.createdAt,
      amount: Number(sale.totalAmount) || 0,
      id: String(sale._id || ''),
    });
  }
  for (const item of returns || []) {
    events.push({
      type: 'return',
      at: businessDay(item.returnDate, item.createdAt),
      createdAt: item.createdAt,
      amount: Number(item.totalReturnAmount) || 0,
    });
  }
  for (const item of payments) {
    if (item.paymentType === 'pay') continue;
    const isReturnPayout = item.paymentType === 'refund' && linked.has(String(item._id || ''));
    events.push({
      type: item.paymentType === 'refund' ? 'refund' : 'receive',
      at: businessDay(item.paymentDate, item.createdAt),
      createdAt: item.createdAt,
      amount: Number(item.paymentAmount) || 0,
      id: String(item._id || ''),
      skip: item.paymentStatus === 'pending' || isReturnPayout,
    });
  }
  events.sort((left, right) => left.at - right.at
    || new Date(left.createdAt || 0) - new Date(right.createdAt || 0)
    || eventRank(left.type) - eventRank(right.type));
  let running = 0;
  const balances = {};
  for (const event of events) {
    if (event.skip) {
      if (event.id) balances[event.id] = roundMoney(running);
      continue;
    }
    running = roundMoney(running + (event.type === 'sale' || event.type === 'refund' ? event.amount : -event.amount));
    if (event.id) balances[event.id] = running;
  }
  return { balances, outstanding: roundMoney(running) };
}

function byRecent(left, right, dateField) {
  const dateDiff = new Date(right[dateField] || 0) - new Date(left[dateField] || 0);
  if (dateDiff) return dateDiff;
  return new Date(right.createdAt || 0) - new Date(left.createdAt || 0);
}

export function filterCustomerSales(sales, params = {}) {
  const search = String(params.search || '').trim().toLowerCase();
  const start = dayKey(params.startDate);
  const end = dayKey(params.endDate);
  return sales.filter((sale) => {
    const day = dayKey(sale.invoiceDate);
    if (start && day && day < start) return false;
    if (end && day && day > end) return false;
    if (!search) return true;
    return [sale.invoiceNumber, sale.saleNumber, sale.customerName, sale.remarks]
      .some((value) => String(value || '').toLowerCase().includes(search));
  });
}

function adjustCachedSummary(cached, sales, payments) {
  const freshSales = sales.filter((sale) => sale.provisional && sale.saleStatus !== 'draft' && sale.saleStatus !== 'cancelled');
  const freshPayments = payments.filter((payment) => payment.provisional && payment.paymentStatus !== 'pending');
  const freshSaleIds = new Set(freshSales.map((sale) => String(sale._id || '')));
  let outstanding = Number(cached.outstandingBalance) || 0;
  outstanding += freshSales.reduce((sum, sale) => {
    const due = sale.outstandingAmount != null
      ? Number(sale.outstandingAmount)
      : (Number(sale.totalAmount) || 0) - (Number(sale.paidAmount) || 0);
    return sum + due;
  }, 0);
  for (const payment of freshPayments) {
    const appliedToFresh = (payment.allocations || [])
      .filter((line) => freshSaleIds.has(String(line.saleId || '')))
      .reduce((sum, line) => sum + (Number(line.amountApplied) || 0), 0);
    const loose = roundMoney((Number(payment.paymentAmount) || 0) - appliedToFresh);
    if (loose <= 0) continue;
    outstanding += payment.paymentType === 'refund' ? loose : -loose;
  }
  const cachedLast = cached.lastPaymentDate ? new Date(cached.lastPaymentDate).getTime() : 0;
  const lastFresh = freshPayments.find((payment) => new Date(payment.paymentDate || 0).getTime() >= cachedLast);
  return {
    ...cached,
    totalPurchases: roundMoney((Number(cached.totalPurchases) || 0) + freshSales.reduce((sum, sale) => sum + (Number(sale.totalAmount) || 0), 0)),
    salesCount: (Number(cached.salesCount) || 0) + freshSales.length,
    outstandingBalance: roundMoney(outstanding),
    customerCreditAmount: roundMoney(Math.max(0, -outstanding)),
    ...(lastFresh ? {
      lastPaymentAmount: roundMoney(lastFresh.paymentAmount),
      lastPaymentDate: lastFresh.paymentDate || null,
      lastPaymentNumber: lastFresh.paymentNumber || lastFresh.receiptNumber || null,
      lastPaymentType: lastFresh.paymentType || null,
      lastPaymentMethod: lastFresh.paymentMethod || null,
      lastPaymentMethodLabel: lastFresh.paymentMethodLabel || null,
    } : {
      lastPaymentMethodLabel: cached.lastPaymentMethodLabel || paymentMethodLabel(cached.lastPaymentMethod),
    }),
    provisional: true,
  };
}

export function assembleCustomerHistory({
  customer,
  sales = [],
  payments = [],
  returns = [],
  cachedSummary = null,
  cachedCustomer = null,
  historyComplete = true,
}) {
  const customerPayments = payments.filter((payment) => !payment.paymentType || payment.paymentType === 'receive' || payment.paymentType === 'refund');
  const pending = sales.some((sale) => sale.provisional) || customerPayments.some((payment) => payment.provisional);
  const preparedReturns = returnsForBalance(sales, customerPayments, returns);
  const { balances, outstanding } = computeBalanceAfter(sales, customerPayments, preparedReturns);
  const presentedSales = sales
    .map((sale) => presentCustomerSale(sale, customerPayments))
    .sort((left, right) => byRecent(left, right, 'invoiceDate'));
  const presentedPayments = customerPayments
    .map((payment) => {
      const computed = balances[String(payment._id || '')];
      const keepServerBalance = !payment.provisional && payment.balanceAfter != null && (!pending || !historyComplete);
      return presentCustomerPayment(payment, keepServerBalance ? payment.balanceAfter : computed);
    })
    .sort((left, right) => byRecent(left, right, 'paymentDate'));
  const activeSales = presentedSales.filter((sale) => sale.saleStatus !== 'cancelled' && sale.saleStatus !== 'draft');
  const lastPayment = presentedPayments.find((payment) => payment.paymentStatus !== 'pending');
  const profile = mergeRecords(customer || {}, cachedCustomer || {});
  const summary = !pending && cachedSummary ? {
    ...cachedSummary,
    lastPaymentMethodLabel: cachedSummary.lastPaymentMethodLabel || paymentMethodLabel(cachedSummary.lastPaymentMethod),
  } : pending && cachedSummary && !historyComplete ? adjustCachedSummary(cachedSummary, presentedSales, presentedPayments) : {
    totalPurchases: roundMoney(activeSales.reduce((sum, sale) => sum + (Number(sale.totalAmount) || 0), 0)),
    salesCount: activeSales.length,
    outstandingBalance: outstanding,
    customerCreditAmount: roundMoney(Math.max(0, -outstanding)),
    lastPaymentAmount: lastPayment ? roundMoney(lastPayment.paymentAmount) : 0,
    lastPaymentDate: lastPayment?.paymentDate || null,
    lastPaymentNumber: lastPayment?.paymentNumber || lastPayment?.receiptNumber || null,
    lastPaymentType: lastPayment?.paymentType || null,
    lastPaymentMethod: lastPayment?.paymentMethod || null,
    lastPaymentMethodLabel: lastPayment?.paymentMethodLabel || null,
    creditLimitAmount: roundMoney(profile.creditLimitAmount || cachedSummary?.creditLimitAmount || 0),
    provisional: pending,
  };
  return {
    sales: presentedSales,
    payments: presentedPayments,
    ledger: {
      customer: {
        ...profile,
        accountStatus: profile.accountStatus || (profile.isActive === false ? 'Inactive Account' : 'Active Account'),
      },
      summary,
    },
  };
}
