import {
  dayKey,
  mergeRecords,
  paymentMethodLabel,
  presentCustomerPayment,
} from './customerHistory.js';

function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function businessDay(value, createdAt) {
  const time = Date.parse(value) || Date.parse(createdAt) || 0;
  if (!time || time < Date.UTC(2000, 0, 1)) return 0;
  const day = new Date(time);
  return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
}

function byRecent(left, right, dateField) {
  const dateDiff = new Date(right[dateField] || 0) - new Date(left[dateField] || 0);
  if (dateDiff) return dateDiff;
  return new Date(right.createdAt || 0) - new Date(left.createdAt || 0);
}

export function presentSupplierPurchase(receipt, tank) {
  const sameTank = !receipt.storageTankId || !tank?._id || String(receipt.storageTankId) === String(tank._id);
  const tankCode = receipt.tankCode || (sameTank ? tank?.tankCode : '') || '';
  const tankName = receipt.tankName || (sameTank ? tank?.tankName : '') || '';
  const status = receipt.receiptStatus || 'confirmed';
  return {
    ...receipt,
    receiptNumber: receipt.receiptNumber || '',
    supplierInvoiceNumber: receipt.supplierInvoiceNumber || '',
    truckRegistrationNumber: receipt.truckRegistrationNumber || '',
    receivedQuantityKg: Number(receipt.receivedQuantityKg) || 0,
    purchaseRatePerKg: roundMoney(receipt.purchaseRatePerKg || 0),
    totalPurchaseAmount: roundMoney(receipt.totalPurchaseAmount || 0),
    paidAmount: roundMoney(receipt.paidAmount || 0),
    outstandingAmount: roundMoney(
      receipt.outstandingAmount != null
        ? receipt.outstandingAmount
        : (Number(receipt.totalPurchaseAmount) || 0) - (Number(receipt.paidAmount) || 0),
    ),
    tankCode,
    tankName,
    remarks: receipt.remarks || '',
    receiptStatus: status,
  };
}

export function computeSupplierBalance(purchases, payments) {
  const events = [];
  for (const purchase of purchases) {
    if (purchase.receiptStatus === 'pending') continue;
    events.push({
      type: 'purchase',
      at: businessDay(purchase.receivedAt, purchase.createdAt),
      createdAt: purchase.createdAt,
      amount: Number(purchase.totalPurchaseAmount) || 0,
      id: String(purchase._id || ''),
    });
  }
  for (const payment of payments) {
    if (payment.paymentType && payment.paymentType !== 'pay') continue;
    events.push({
      type: 'pay',
      at: businessDay(payment.paymentDate, payment.createdAt),
      createdAt: payment.createdAt,
      amount: Number(payment.paymentAmount) || 0,
      id: String(payment._id || ''),
      skip: payment.paymentStatus === 'pending',
    });
  }
  events.sort((left, right) => left.at - right.at
    || new Date(left.createdAt || 0) - new Date(right.createdAt || 0)
    || (left.type === 'purchase' ? 0 : 1) - (right.type === 'purchase' ? 0 : 1));
  let running = 0;
  const balances = {};
  for (const event of events) {
    if (event.skip) {
      if (event.id) balances[event.id] = roundMoney(running);
      continue;
    }
    running = roundMoney(running + (event.type === 'purchase' ? event.amount : -event.amount));
    if (event.id) balances[event.id] = running;
  }
  return { balances, outstanding: roundMoney(running) };
}

export function filterSupplierPurchases(purchases, params = {}) {
  const search = String(params.search || '').trim().toLowerCase();
  const start = dayKey(params.startDate);
  const end = dayKey(params.endDate);
  return purchases.filter((purchase) => {
    const day = dayKey(purchase.receivedAt);
    if (start && day && day < start) return false;
    if (end && day && day > end) return false;
    if (params.receiptStatus && purchase.receiptStatus !== params.receiptStatus) return false;
    if (!search) return true;
    return [purchase.receiptNumber, purchase.supplierInvoiceNumber, purchase.truckRegistrationNumber, purchase.remarks]
      .some((value) => String(value || '').toLowerCase().includes(search));
  });
}

function adjustCachedSummary(cached, purchases, payments) {
  const freshPurchases = purchases.filter((purchase) => purchase.provisional && purchase.receiptStatus !== 'pending');
  const freshPayments = payments.filter((payment) => payment.provisional && payment.paymentStatus !== 'pending');
  const freshIds = new Set(freshPurchases.map((purchase) => String(purchase._id || '')));
  let outstanding = Number(cached.outstandingBalance) || 0;
  outstanding += freshPurchases.reduce((sum, purchase) => sum + (Number(purchase.outstandingAmount) || 0), 0);
  for (const payment of freshPayments) {
    const appliedToFresh = (payment.allocations || [])
      .filter((line) => freshIds.has(String(line.lpgReceiptId || line.saleId || '')))
      .reduce((sum, line) => sum + (Number(line.amountApplied) || 0), 0);
    const loose = roundMoney((Number(payment.paymentAmount) || 0) - appliedToFresh);
    if (loose > 0) outstanding -= loose;
  }
  const cachedLast = cached.lastPaymentDate ? new Date(cached.lastPaymentDate).getTime() : 0;
  const lastFresh = freshPayments.find((payment) => new Date(payment.paymentDate || 0).getTime() >= cachedLast);
  return {
    ...cached,
    totalPurchases: roundMoney((Number(cached.totalPurchases) || 0) + freshPurchases.reduce((sum, purchase) => sum + (Number(purchase.totalPurchaseAmount) || 0), 0)),
    purchaseCount: (Number(cached.purchaseCount) || 0) + freshPurchases.length,
    totalQuantityKg: roundMoney((Number(cached.totalQuantityKg) || 0) + freshPurchases.reduce((sum, purchase) => sum + (Number(purchase.receivedQuantityKg) || 0), 0)),
    outstandingBalance: roundMoney(outstanding),
    ...(lastFresh ? {
      lastPaymentAmount: roundMoney(lastFresh.paymentAmount),
      lastPaymentDate: lastFresh.paymentDate || null,
      lastPaymentNumber: lastFresh.paymentNumber || lastFresh.receiptNumber || null,
      lastPaymentMethod: lastFresh.paymentMethod || null,
      lastPaymentMethodLabel: lastFresh.paymentMethodLabel || null,
    } : {
      lastPaymentMethodLabel: cached.lastPaymentMethodLabel || paymentMethodLabel(cached.lastPaymentMethod),
    }),
    provisional: true,
  };
}

export function assembleSupplierHistory({
  supplier,
  purchases = [],
  payments = [],
  tank = null,
  cachedSummary = null,
  cachedSupplier = null,
  historyComplete = true,
}) {
  const supplierPayments = payments.filter((payment) => !payment.paymentType || payment.paymentType === 'pay');
  const pending = purchases.some((purchase) => purchase.provisional) || supplierPayments.some((payment) => payment.provisional);
  const { balances, outstanding } = computeSupplierBalance(purchases, supplierPayments);
  const presentedPurchases = purchases
    .map((purchase) => presentSupplierPurchase(purchase, tank))
    .sort((left, right) => byRecent(left, right, 'receivedAt'));
  const presentedPayments = supplierPayments
    .map((payment) => {
      const computed = balances[String(payment._id || '')];
      const keepServerBalance = !payment.provisional && payment.balanceAfter != null && (!pending || !historyComplete);
      return presentCustomerPayment(payment, keepServerBalance ? payment.balanceAfter : computed);
    })
    .sort((left, right) => byRecent(left, right, 'paymentDate'));
  const confirmed = presentedPurchases.filter((purchase) => purchase.receiptStatus !== 'pending');
  const profile = mergeRecords(supplier || {}, cachedSupplier || {});
  const lastPayment = presentedPayments.find((payment) => payment.paymentStatus !== 'pending');
  const summary = !pending && cachedSummary ? {
    ...cachedSummary,
    lastPaymentMethodLabel: cachedSummary.lastPaymentMethodLabel || paymentMethodLabel(cachedSummary.lastPaymentMethod),
  } : pending && cachedSummary && !historyComplete ? adjustCachedSummary(cachedSummary, presentedPurchases, presentedPayments) : {
    totalPurchases: roundMoney(confirmed.reduce((sum, purchase) => sum + (Number(purchase.totalPurchaseAmount) || 0), 0)),
    purchaseCount: confirmed.length,
    totalQuantityKg: roundMoney(confirmed.reduce((sum, purchase) => sum + (Number(purchase.receivedQuantityKg) || 0), 0)),
    outstandingBalance: outstanding,
    lastPaymentAmount: lastPayment ? roundMoney(lastPayment.paymentAmount) : 0,
    lastPaymentDate: lastPayment?.paymentDate || null,
    lastPaymentNumber: lastPayment?.paymentNumber || lastPayment?.receiptNumber || null,
    lastPaymentMethod: lastPayment?.paymentMethod || null,
    lastPaymentMethodLabel: lastPayment?.paymentMethodLabel || null,
    creditLimitAmount: roundMoney(profile.creditLimitAmount || cachedSummary?.creditLimitAmount || 0),
    provisional: pending,
  };
  return {
    purchases: presentedPurchases,
    payments: presentedPayments,
    ledger: {
      supplier: {
        ...profile,
        accountStatus: profile.accountStatus || (profile.isActive === false ? 'Inactive Account' : 'Active Account'),
      },
      summary,
    },
  };
}
