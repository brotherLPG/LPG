const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function formatRs(value) {
  return `Rs. ${roundMoney(value).toLocaleString('en-US')}`;
}

export function businessDateKey(value) {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return formatInKarachi(value);
  }
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const date = new Date(text);
  if (!Number.isNaN(date.getTime())) return formatInKarachi(date);
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function formatInKarachi(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const read = (type) => parts.find((part) => part.type === type)?.value || '';
  return `${read('year')}-${read('month')}-${read('day')}`;
}

function formatDateLabel(key) {
  const [, month, day] = String(key || '').split('-');
  const index = Number(month) - 1;
  if (!MONTHS_SHORT[index] || !day) return key || '';
  return `${MONTHS_SHORT[index]} ${Number(day)}`;
}

function inWindow(value, start, end, series) {
  const key = businessDateKey(value);
  if (!key) return false;
  if (start && end) return key >= start && key <= end;
  const dates = (series || []).map((point) => businessDateKey(point.date)).filter(Boolean).sort();
  if (!dates.length) return false;
  return key >= dates[0] && key <= dates[dates.length - 1];
}

function changeMetric(currentAmount, previousAmount, days, label) {
  const current = roundMoney(currentAmount);
  const previous = roundMoney(previousAmount);
  const changePercent = previous === 0
    ? (current > 0 ? 100 : 0)
    : Math.round((((current - previous) / previous) * 100) * 10) / 10;
  const sign = changePercent > 0 ? '+' : '';
  return {
    label,
    amount: current,
    formattedAmount: formatRs(current),
    previousAmount: previous,
    previousFormattedAmount: formatRs(previous),
    changePercent,
    changeLabel: `${sign}${changePercent}% vs. previous ${days} days`,
    trend: changePercent > 0 ? 'up' : changePercent < 0 ? 'down' : 'flat',
  };
}

function sumField(rows, field) {
  return roundMoney(rows.reduce((sum, row) => sum + (Number(row[field]) || 0), 0));
}

function highlightsFor(series, previous = {}) {
  let highestSales = series[0];
  let highestReceived = series[0];
  for (const point of series) {
    if ((Number(point.salesAmount) || 0) > (Number(highestSales?.salesAmount) || 0)) highestSales = point;
    if ((Number(point.receivedAmount) || 0) > (Number(highestReceived?.receivedAmount) || 0)) highestReceived = point;
  }
  const average = series.length
    ? roundMoney(series.reduce((sum, point) => sum + (Number(point.differenceAmount) || 0), 0) / series.length)
    : 0;
  return {
    highestSales: highestSales ? {
      ...previous.highestSales,
      label: previous.highestSales?.label || 'Highest Sales',
      amount: highestSales.salesAmount,
      formattedAmount: formatRs(highestSales.salesAmount),
      date: highestSales.date,
      dateLabel: highestSales.dateLabel,
    } : previous.highestSales,
    highestReceivedPayment: highestReceived ? {
      ...previous.highestReceivedPayment,
      label: previous.highestReceivedPayment?.label || 'Highest Received Payment',
      amount: highestReceived.receivedAmount,
      formattedAmount: formatRs(highestReceived.receivedAmount),
      date: highestReceived.date,
      dateLabel: highestReceived.dateLabel,
    } : previous.highestReceivedPayment,
    averageDifference: {
      ...previous.averageDifference,
      label: previous.averageDifference?.label || 'Average Difference',
      amount: average,
      formattedAmount: formatRs(average),
      description: previous.averageDifference?.description || 'per day',
    },
  };
}

function blankPoint(date) {
  return {
    date,
    dateLabel: formatDateLabel(date),
    salesAmount: 0,
    salesFormattedAmount: formatRs(0),
    receivedAmount: 0,
    receivedFormattedAmount: formatRs(0),
    differenceAmount: 0,
  };
}

function addToSeries(series, date, field, amount) {
  if (!date || !amount) return;
  let point = series.find((item) => businessDateKey(item.date) === date);
  if (!point) {
    point = blankPoint(date);
    series.push(point);
    series.sort((left, right) => String(left.date).localeCompare(String(right.date)));
  }
  if (field === 'sales') {
    point.salesAmount = roundMoney((Number(point.salesAmount) || 0) + amount);
    point.salesFormattedAmount = formatRs(point.salesAmount);
  } else {
    point.receivedAmount = roundMoney((Number(point.receivedAmount) || 0) + amount);
    point.receivedFormattedAmount = formatRs(point.receivedAmount);
  }
  point.differenceAmount = roundMoney((Number(point.salesAmount) || 0) - (Number(point.receivedAmount) || 0));
}

export function scaleOperationsOverview(data, days) {
  const series = data?.salesPaymentTrend?.series;
  if (!data?.kpis || !Array.isArray(series) || !series.length) return data;
  const requested = Math.min(90, Math.max(1, Number(days) || Number(data.kpis.periodDays) || series.length));
  const currentDays = Number(data.kpis.periodDays) || Number(data.salesPaymentTrend.periodDays) || series.length;
  if (requested === currentDays) return data;
  if (series.length < requested) return data;

  const current = series.slice(-requested).map((point) => ({ ...point }));
  const previous = series.slice(-(requested * 2), -requested);
  const salesCurrent = sumField(current, 'salesAmount');
  const receivedCurrent = sumField(current, 'receivedAmount');
  const salesPrevious = previous.length === requested
    ? sumField(previous, 'salesAmount')
    : Number(data.kpis.totalSales?.previousAmount) || 0;
  const receivedPrevious = previous.length === requested
    ? sumField(previous, 'receivedAmount')
    : Number(data.kpis.totalReceivedPayment?.previousAmount) || 0;
  const outstanding = roundMoney(Math.max(0, salesCurrent - receivedCurrent));

  return {
    ...data,
    kpis: {
      ...data.kpis,
      periodDays: requested,
      periodStart: businessDateKey(current[0].date),
      periodEnd: businessDateKey(current[current.length - 1].date),
      totalSales: changeMetric(salesCurrent, salesPrevious, requested, data.kpis.totalSales?.label || 'Total Sales'),
      totalReceivedPayment: changeMetric(
        receivedCurrent,
        receivedPrevious,
        requested,
        data.kpis.totalReceivedPayment?.label || 'Total Received Payment',
      ),
      outstandingReceivable: {
        ...data.kpis.outstandingReceivable,
        label: data.kpis.outstandingReceivable?.label || 'Outstanding Receivable',
        amount: outstanding,
        formattedAmount: formatRs(outstanding),
        description: data.kpis.outstandingReceivable?.description || 'Sales minus received',
      },
    },
    salesPaymentTrend: {
      ...data.salesPaymentTrend,
      periodLabel: `Last ${requested} days`,
      periodDays: requested,
      series: current,
      highlights: highlightsFor(current, data.salesPaymentTrend.highlights),
    },
  };
}

function saleListItem(record) {
  return {
    saleId: record._id,
    invoiceNumber: record.invoiceNumber || record.saleNumber,
    customerId: record.customerId || null,
    customerName: record.customerName || '',
    customerCode: record.customerCode || '',
    invoiceDate: record.invoiceDate || null,
    totalAmount: roundMoney(record.totalAmount),
    formattedTotalAmount: formatRs(record.totalAmount),
    saleStatus: record.saleStatus,
    paymentStatus: record.paymentStatus,
    provisional: true,
  };
}

function paymentListItem(record) {
  return {
    paymentId: record._id,
    receiptNumber: record.paymentNumber,
    paymentNumber: record.paymentNumber,
    payeeAccountName: record.partyName || record.accountName || '',
    partyName: record.partyName || '',
    paymentType: record.paymentType,
    paymentDate: record.paymentDate || null,
    paymentAmount: roundMoney(record.paymentAmount),
    formattedPaymentAmount: formatRs(record.paymentAmount),
    paymentStatus: record.paymentStatus,
    provisional: true,
  };
}

export function applyDashboardActivity(data, pendingSales = [], pendingPayments = []) {
  if (!data) return data;

  const sales = pendingSales
    .filter(({ record }) => record && record.saleStatus !== 'draft' && record.saleStatus !== 'cancelled');
  const payments = pendingPayments
    .filter(({ record }) => record && record.paymentStatus !== 'pending');

  const seenSales = new Set();
  const saleItems = sales.map(({ record, hideIds }) => {
    [record._id, ...(hideIds || [])].filter(Boolean).forEach((id) => seenSales.add(String(id)));
    return saleListItem(record);
  });
  const recentSales = {
    title: data.recentSales?.title || 'Recent Sales',
    subtitle: data.recentSales?.subtitle || 'Latest invoices from distributors',
    viewAllPath: data.recentSales?.viewAllPath || '/sales',
    ...(data.recentSales || {}),
    items: [
      ...saleItems,
      ...((data.recentSales?.items) || []).filter((item) => !seenSales.has(String(item.saleId))),
    ].slice(0, Math.max(5, saleItems.length, data.recentSales?.items?.length || 0)),
  };

  const seenPayments = new Set();
  const paymentItems = payments.map(({ record, hideIds }) => {
    [record._id, ...(hideIds || [])].filter(Boolean).forEach((id) => seenPayments.add(String(id)));
    return paymentListItem(record);
  });
  const recentPayments = {
    title: data.recentPayments?.title || 'Recent Payments',
    subtitle: data.recentPayments?.subtitle || 'Latest collections and supplier payments',
    viewAllPath: data.recentPayments?.viewAllPath || '/payments',
    ...(data.recentPayments || {}),
    items: [
      ...paymentItems,
      ...((data.recentPayments?.items) || []).filter((item) => !seenPayments.has(String(item.paymentId))),
    ].slice(0, Math.max(5, paymentItems.length, data.recentPayments?.items?.length || 0)),
  };

  let next = { ...data, recentSales, recentPayments };
  const periodStart = data.kpis?.periodStart;
  const periodEnd = data.kpis?.periodEnd;
  const series = data.salesPaymentTrend?.series;
  const salesDelta = roundMoney(sales.reduce((sum, { serverId, record }) => {
    if (serverId) return sum;
    if (!inWindow(record.invoiceDate, periodStart, periodEnd, series)) return sum;
    return sum + (Number(record.totalAmount) || 0);
  }, 0));
  const receivedDelta = roundMoney(payments.reduce((sum, { serverId, record }) => {
    if (serverId) return sum;
    if (record.paymentType && record.paymentType !== 'receive') return sum;
    if (!inWindow(record.paymentDate, periodStart, periodEnd, series)) return sum;
    return sum + (Number(record.paymentAmount) || 0);
  }, 0));

  if (next.kpis && (salesDelta || receivedDelta)) {
    const totalSales = changeMetric(
      (Number(next.kpis.totalSales?.amount) || 0) + salesDelta,
      next.kpis.totalSales?.previousAmount,
      next.kpis.periodDays,
      next.kpis.totalSales?.label || 'Total Sales',
    );
    const totalReceivedPayment = changeMetric(
      (Number(next.kpis.totalReceivedPayment?.amount) || 0) + receivedDelta,
      next.kpis.totalReceivedPayment?.previousAmount,
      next.kpis.periodDays,
      next.kpis.totalReceivedPayment?.label || 'Total Received Payment',
    );
    const outstanding = roundMoney(Math.max(0, totalSales.amount - totalReceivedPayment.amount));
    next = {
      ...next,
      kpis: {
        ...next.kpis,
        totalSales,
        totalReceivedPayment,
        outstandingReceivable: {
          ...next.kpis.outstandingReceivable,
          amount: outstanding,
          formattedAmount: formatRs(outstanding),
        },
      },
    };
  }

  if (Array.isArray(series) && (salesDelta || receivedDelta)) {
    const nextSeries = series.map((point) => ({ ...point }));
    for (const { serverId, record } of sales) {
      if (serverId || !inWindow(record.invoiceDate, periodStart, periodEnd, series)) continue;
      addToSeries(nextSeries, businessDateKey(record.invoiceDate), 'sales', Number(record.totalAmount) || 0);
    }
    for (const { serverId, record } of payments) {
      if (serverId || (record.paymentType && record.paymentType !== 'receive')) continue;
      if (!inWindow(record.paymentDate, periodStart, periodEnd, series)) continue;
      addToSeries(nextSeries, businessDateKey(record.paymentDate), 'received', Number(record.paymentAmount) || 0);
    }
    next = {
      ...next,
      salesPaymentTrend: {
        ...next.salesPaymentTrend,
        series: nextSeries,
        highlights: highlightsFor(nextSeries, next.salesPaymentTrend?.highlights),
      },
    };
  }

  return next;
}

function stockStatusOf(item) {
  const qty = Number(item.currentQuantity) || 0;
  const min = Number(item.minimumStockLevel) || 0;
  if (qty <= 0) return { stockStatus: 'out-of-stock', stockStatusLabel: 'Out of Stock' };
  if (min > 0 && qty <= min) return { stockStatus: 'low-stock', stockStatusLabel: 'Low Stock' };
  return { stockStatus: 'in-stock', stockStatusLabel: 'In Stock' };
}

function alertSeverity(currentQuantity, minimumStockLevel, stockStatus) {
  const qty = Number(currentQuantity) || 0;
  const min = Number(minimumStockLevel) || 0;
  const ratio = min > 0 ? qty / min : 0;
  if (stockStatus === 'out-of-stock' || qty <= 0 || qty <= 5 || ratio <= 0.25) {
    return { alertSeverity: 'critical', statusColor: 'red' };
  }
  return { alertSeverity: 'warning', statusColor: 'orange' };
}

export function isLowStock(item) {
  if (!item || item.isActive === false) return false;
  const qty = Number(item.currentQuantity) || 0;
  const min = item.minimumStockLevel == null ? 0 : Number(item.minimumStockLevel) || 0;
  return qty <= 0 || (min > 0 && qty <= min);
}

export function buildLowStockAlerts(items, limit = 10) {
  const cap = Math.min(50, Math.max(1, Number(limit) || 10));
  const alerts = (items || [])
    .filter(isLowStock)
    .sort((left, right) => {
      const byQty = (Number(left.currentQuantity) || 0) - (Number(right.currentQuantity) || 0);
      if (byQty !== 0) return byQty;
      return String(left.itemName || '').localeCompare(String(right.itemName || ''));
    })
    .slice(0, cap)
    .map((item) => {
      const currentQuantity = roundMoney(Number(item.currentQuantity) || 0);
      const minimumStockLevel = roundMoney(Number(item.minimumStockLevel) || 0);
      const status = stockStatusOf({ currentQuantity, minimumStockLevel });
      const severity = alertSeverity(currentQuantity, minimumStockLevel, status.stockStatus);
      const stockRatio = minimumStockLevel > 0
        ? Math.min(1, roundMoney(currentQuantity / minimumStockLevel))
        : 0;
      return {
        itemId: item._id || item.itemId,
        itemCode: item.itemCode,
        itemName: item.itemName,
        itemCategory: item.itemCategory,
        unitOfMeasure: item.unitOfMeasure,
        currentQuantity,
        minimumStockLevel,
        stockRatio,
        progressPercent: roundMoney(stockRatio * 100),
        remainingLabel: `${currentQuantity} remaining · Min ${minimumStockLevel}`,
        ...status,
        ...severity,
      };
    });

  alerts.sort((left, right) => {
    const severityRank = { critical: 0, warning: 1 };
    const bySeverity = (severityRank[left.alertSeverity] ?? 2) - (severityRank[right.alertSeverity] ?? 2);
    if (bySeverity !== 0) return bySeverity;
    return left.stockRatio - right.stockRatio;
  });

  return {
    title: 'Low-Stock Alerts',
    alertCount: alerts.length,
    viewInventoryPath: '/inventory-items',
    items: alerts,
  };
}
