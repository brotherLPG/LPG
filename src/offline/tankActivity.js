function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function lineTypeName(line, types = []) {
  const typeId = line?.cylinderTypeId?._id || line?.cylinderTypeId || line?.cylinderType?._id;
  const known = types.find((item) => String(item._id || '') === String(typeId || ''));
  return known?.typeName || line?.cylinderTypeName || line?.cylinderType?.typeName || '';
}

export function presentDashboardBatch(record, types = []) {
  const lines = Array.isArray(record?.lines) && record.lines.length
    ? record.lines
    : (record?.cylinderTypeId || record?.cylinderTypeName
      ? [{
          cylinderTypeId: record.cylinderTypeId,
          cylinderTypeName: record.cylinderTypeName,
          cylinderCount: record.cylinderCount,
        }]
      : []);
  const named = lines.map((line) => ({
    name: lineTypeName(line, types),
    count: Number(line.cylinderCount) || 0,
  })).filter((line) => line.name);
  const typeName = named.length > 1
    ? named.map((line) => `${line.name} × ${line.count}`).join(', ')
    : (named[0]?.name || record?.cylinderTypeName || record?.typeName || '');
  const cylinderCount = Number(record?.cylinderCount) || named.reduce((sum, line) => sum + line.count, 0);
  const actualLpgUsedKg = record?.actualLpgUsedKg != null
    ? roundMoney(record.actualLpgUsedKg)
    : roundMoney(lines.reduce((sum, line) => sum + (Number(line.actualLpgUsedKg) || 0), 0));
  return {
    _id: record?._id,
    batchNumber: record?.batchNumber || '',
    fillingDate: record?.fillingDate || record?.createdAt || null,
    cylinderCount,
    typeName,
    cylinderDescription: record?.cylinderDescription || typeName,
    actualLpgUsedKg,
    sourceTankName: record?.sourceTankName || record?.tank?.tankName || '',
    batchStatus: record?.batchStatus || 'completed',
    provisional: record?.provisional === true,
  };
}

export function presentDashboardReceipt(record, supplierName = '') {
  return {
    _id: record?._id,
    receiptNumber: record?.receiptNumber || '',
    receivedAt: record?.receivedAt || record?.createdAt || null,
    receivedQuantityKg: Number(record?.receivedQuantityKg) || 0,
    leakQuantityKg: Number(record?.leakQuantityKg) || 0,
    netQuantityKg: record?.netQuantityKg != null && record?.netQuantityKg !== ''
      ? Number(record.netQuantityKg) || 0
      : roundMoney((Number(record?.receivedQuantityKg) || 0) - (Number(record?.leakQuantityKg) || 0)),
    supplierId: record?.supplierId?._id || record?.supplierId || null,
    supplierName: record?.supplierName || record?.supplierId?.supplierName || supplierName || '',
    provisional: record?.provisional === true,
  };
}

export function fillingChange(row) {
  const record = row?.record || row || {};
  const before = row?.stockBaseline || null;
  const currentPending = record.batchStatus === 'pending';
  const beforePending = !before || before.batchStatus === 'pending';
  const currentKg = currentPending ? 0 : Number(record.actualLpgUsedKg) || 0;
  const beforeKg = !before || beforePending ? 0 : Number(before.actualLpgUsedKg) || 0;
  const currentResidual = currentPending ? 0 : Number(record.residualRecoveredKg) || 0;
  const beforeResidual = !before || beforePending ? 0 : Number(before.residualRecoveredKg) || 0;
  const isNew = !row?.serverId && !before;
  return {
    batches: isNew ? 1 : 0,
    kg: roundMoney(currentKg - beforeKg),
    residual: roundMoney(currentResidual - beforeResidual),
    completed: (currentPending ? 0 : 1) - (before ? (beforePending ? 0 : 1) : 0),
    pending: (currentPending ? 1 : 0) - (before ? (beforePending ? 1 : 0) : 0),
  };
}

function inCurrentMonth(value, now) {
  const date = new Date(value || 0);
  if (Number.isNaN(date.getTime())) return false;
  return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
}

export function receiptChange(row, now = new Date()) {
  const record = row?.record || row || {};
  const before = row?.stockBaseline || null;
  const currentMonth = inCurrentMonth(record.receivedAt, now);
  const beforeMonth = Boolean(before) && inCurrentMonth(before.receivedAt, now);
  return {
    shipments: (currentMonth ? 1 : 0) - (before ? (beforeMonth ? 1 : 0) : 0),
    kg: roundMoney((currentMonth ? Number(record.receivedQuantityKg) || 0 : 0) - (beforeMonth ? Number(before.receivedQuantityKg) || 0 : 0)),
    cost: roundMoney((currentMonth ? Number(record.totalPurchaseAmount) || 0 : 0) - (beforeMonth ? Number(before.totalPurchaseAmount) || 0 : 0)),
    pending: (record.receiptStatus === 'pending' ? 1 : 0) - (before ? (before.receiptStatus === 'pending' ? 1 : 0) : 0),
  };
}

export function applyReceiptSummary(summary, changes) {
  return {
    ...summary,
    thisMonthReceipts: (Number(summary.thisMonthReceipts) || 0) + changes.reduce((sum, change) => sum + change.shipments, 0),
    thisMonthQuantityKg: roundMoney((Number(summary.thisMonthQuantityKg) || 0) + changes.reduce((sum, change) => sum + change.kg, 0)),
    thisMonthPurchaseCost: roundMoney((Number(summary.thisMonthPurchaseCost) || 0) + changes.reduce((sum, change) => sum + change.cost, 0)),
    pendingReceipts: (Number(summary.pendingReceipts) || 0) + changes.reduce((sum, change) => sum + change.pending, 0),
  };
}

export function applyFillingSummary(summary, changes) {
  return {
    ...summary,
    totalBatches: (Number(summary.totalBatches) || 0) + changes.reduce((sum, change) => sum + change.batches, 0),
    totalQuantityKg: roundMoney((Number(summary.totalQuantityKg) || 0) + changes.reduce((sum, change) => sum + change.kg, 0)),
    totalResidualRecoveredKg: roundMoney((Number(summary.totalResidualRecoveredKg) || 0) + changes.reduce((sum, change) => sum + change.residual, 0)),
    completed: (Number(summary.completed) || 0) + changes.reduce((sum, change) => sum + change.completed, 0),
    pending: (Number(summary.pending) || 0) + changes.reduce((sum, change) => sum + change.pending, 0),
  };
}
