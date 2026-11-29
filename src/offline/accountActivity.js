function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function blank(value) {
  return value == null || value === '';
}

function stamp(item, remaining) {
  const amount = roundMoney(item.amount || item.inwardAmount || item.outwardAmount || 0);
  const direction = item.direction || (Number(item.inwardAmount) > 0 ? 'inward' : 'outward');
  return {
    ...item,
    amount,
    direction,
    directionLabel: item.directionLabel || item.paymentTypeLabel || '',
    partyName: item.partyName || '',
    partyCode: item.partyCode || '',
    transactionNumber: item.transactionNumber || '',
    inwardAmount: direction === 'inward' ? amount : 0,
    outwardAmount: direction === 'outward' ? amount : 0,
    statusLabel: item.statusLabel || item.status || '',
    balanceAfter: remaining,
    remainingBalance: remaining,
  };
}

export function presentAccountPayment(payment) {
  const type = payment.paymentType || 'receive';
  const direction = type === 'receive' ? 'inward' : 'outward';
  const labels = {
    receive: 'Customer Receipt (Inward)',
    pay: 'Supplier Payment (Outward)',
    refund: 'Customer Refund (Outward)',
  };
  const amount = roundMoney(payment.paymentAmount || payment.amount || 0);
  return stamp({
    ...payment,
    source: 'payment',
    transactionNumber: payment.transactionNumber || payment.paymentNumber || payment.receiptNumber || '',
    transactionDate: payment.transactionDate || payment.paymentDate,
    direction,
    directionLabel: labels[type] || payment.directionLabel || '',
    amount,
    status: payment.paymentStatus || payment.status || 'recorded',
    statusLabel: payment.paymentStatusLabel || payment.statusLabel || 'Recorded',
  }, payment.remainingBalance ?? payment.balanceAfter ?? null);
}

export function presentAccountExpense(expense) {
  const amount = roundMoney(expense.expenseAmount || expense.amount || expense.outwardAmount || 0);
  const status = expense.expenseStatus || expense.status || 'paid';
  return stamp({
    ...expense,
    source: 'expense',
    transactionNumber: expense.transactionNumber || expense.expenseNumber || '',
    transactionDate: expense.transactionDate || expense.paymentDate || expense.expenseDate,
    direction: 'outward',
    directionLabel: 'Expense (Outward)',
    partyName: expense.partyName || expense.vendorPayeeName || expense.categoryName || '',
    partyCode: expense.partyCode || expense.categoryCode || '',
    amount,
    status,
    statusLabel: expense.expenseStatusLabel || expense.statusLabel || (status === 'paid' ? 'Paid' : 'Pending'),
  }, expense.remainingBalance ?? expense.balanceAfter ?? null);
}

function eventTime(item) {
  const time = Date.parse(item.transactionDate) || Date.parse(item.createdAt) || 0;
  return time > Date.UTC(2000, 0, 1) ? time : 0;
}

function computeRunning(opening, transactions) {
  const ordered = [...transactions].sort((left, right) => eventTime(left) - eventTime(right)
    || new Date(left.createdAt || 0) - new Date(right.createdAt || 0));
  let running = roundMoney(opening || 0);
  const balances = new Map();
  for (const item of ordered) {
    if (item.status !== 'pending') {
      running = roundMoney(running + (item.direction === 'inward' ? Number(item.amount) || 0 : -(Number(item.amount) || 0)));
    }
    balances.set(String(item._id || item.transactionNumber || ''), roundMoney(running));
  }
  return { balances, closing: roundMoney(running) };
}

function posted(transactions) {
  return transactions.filter((item) => item.status !== 'pending');
}

function summaryFrom(account, transactions) {
  const rows = posted(transactions);
  const inward = rows.filter((item) => item.direction === 'inward');
  const outward = rows.filter((item) => item.direction === 'outward');
  const totalInward = roundMoney(inward.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
  const totalOutward = roundMoney(outward.reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
  const last = [...rows].sort((left, right) => eventTime(right) - eventTime(left))[0] || null;
  return {
    openingBalanceAmount: roundMoney(account.openingBalanceAmount || 0),
    currentBalanceAmount: roundMoney((Number(account.openingBalanceAmount) || 0) + totalInward - totalOutward),
    totalInward,
    totalOutward,
    netMovement: roundMoney(totalInward - totalOutward),
    inwardCount: inward.length,
    outwardCount: outward.length,
    transactionCount: rows.length,
    lastTransactionAmount: last ? roundMoney(last.amount) : 0,
    lastTransactionDate: last?.transactionDate || null,
    lastTransactionNumber: last?.transactionNumber || null,
    lastTransactionDirection: last?.direction || null,
    lastTransactionDirectionLabel: last?.directionLabel || null,
  };
}

function adjustSummary(summary, fresh) {
  const rows = posted(fresh);
  const inward = roundMoney(rows.filter((item) => item.direction === 'inward').reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
  const outward = roundMoney(rows.filter((item) => item.direction === 'outward').reduce((sum, item) => sum + (Number(item.amount) || 0), 0));
  const totalInward = roundMoney((Number(summary.totalInward) || 0) + inward);
  const totalOutward = roundMoney((Number(summary.totalOutward) || 0) + outward);
  const next = {
    ...summary,
    totalInward,
    totalOutward,
    netMovement: roundMoney(totalInward - totalOutward),
    currentBalanceAmount: roundMoney((Number(summary.currentBalanceAmount) || 0) + inward - outward),
    inwardCount: (Number(summary.inwardCount) || 0) + rows.filter((item) => item.direction === 'inward').length,
    outwardCount: (Number(summary.outwardCount) || 0) + rows.filter((item) => item.direction === 'outward').length,
    transactionCount: (Number(summary.transactionCount) || 0) + rows.length,
  };
  const latest = [...rows].sort((left, right) => eventTime(right) - eventTime(left))[0];
  if (latest && eventTime(latest) >= eventTime({ transactionDate: summary.lastTransactionDate })) {
    next.lastTransactionAmount = roundMoney(latest.amount);
    next.lastTransactionDate = latest.transactionDate || null;
    next.lastTransactionNumber = latest.transactionNumber || null;
    next.lastTransactionDirection = latest.direction || null;
    next.lastTransactionDirectionLabel = latest.directionLabel || null;
  }
  return next;
}

export function filterAccountTransactions(rows, params = {}) {
  const search = String(params.search || '').trim().toLowerCase();
  return rows.filter((item) => {
    if (params.direction && item.direction !== params.direction) return false;
    if (params.source && item.source !== params.source) return false;
    if (!search) return true;
    return [item.transactionNumber, item.partyName, item.partyCode, item.directionLabel, item.referenceNumber, item.remarks]
      .some((value) => String(value || '').toLowerCase().includes(search));
  });
}

export function assembleAccountBook({
  account = {},
  cachedAccount = null,
  cachedSummary = null,
  transactions = [],
  historyComplete = true,
}) {
  const profile = { ...(account || {}) };
  for (const [key, value] of Object.entries(cachedAccount || {})) {
    if (blank(profile[key]) && !blank(value)) profile[key] = value;
  }
  if (!cachedAccount?.accountCategoryLabel) delete profile.accountCategoryLabel;
  const pending = transactions.some((item) => item.provisional);
  const fresh = transactions.filter((item) => item.fresh);
  const useFull = !cachedSummary || (pending && historyComplete);
  const summary = !pending && cachedSummary
    ? cachedSummary
    : useFull
      ? summaryFrom(profile, transactions)
      : adjustSummary(cachedSummary, fresh);
  const { balances } = computeRunning(profile.openingBalanceAmount, transactions);
  let freshRunning = roundMoney(cachedSummary?.currentBalanceAmount || profile.openingBalanceAmount || 0);
  const freshOrder = [...fresh].sort((left, right) => eventTime(left) - eventTime(right));
  const freshBalances = new Map();
  for (const item of freshOrder) {
    if (item.status !== 'pending') {
      freshRunning = roundMoney(freshRunning + (item.direction === 'inward' ? Number(item.amount) || 0 : -(Number(item.amount) || 0)));
    }
    freshBalances.set(String(item._id || ''), roundMoney(freshRunning));
  }
  const rows = transactions
    .map((item) => {
      const key = String(item._id || item.transactionNumber || '');
      const keepServer = !item.provisional && (item.balanceAfter != null || item.remainingBalance != null) && (!pending || !historyComplete);
      const remaining = keepServer
        ? (item.remainingBalance ?? item.balanceAfter)
        : (useFull ? balances.get(key) : (freshBalances.get(String(item._id || '')) ?? item.balanceAfter ?? item.remainingBalance));
      return stamp(item, remaining);
    })
    .sort((left, right) => new Date(right.createdAt || 0) - new Date(left.createdAt || 0));
  return {
    account: {
      ...profile,
      accountStatus: profile.accountStatus || (profile.isActive === false ? 'Inactive' : 'Active'),
      currentBalanceAmount: summary.currentBalanceAmount,
    },
    summary,
    transactions: rows,
  };
}
