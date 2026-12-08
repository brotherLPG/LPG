import { useNavigate } from "react-router-dom";
import { AlertTriangle, CirclePlus } from "lucide-react";
import StorageTanksimage from "../../assets/Images/StorageTanks.jpg"
import GlobalTable from "../../utils/GlobalTable"
import { useStorageTankDashboard } from "../../queries/storageTanks/storageTanks.queries"

function stockLevelTone(percent) {
  if (percent >= 70) {
    return {
      bar: "from-emerald-400 via-green-500 to-emerald-600",
      badge: "bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
      alert: "bg-emerald-50 dark:bg-emerald-950 border-emerald-200 dark:border-emerald-800",
      alertText: "text-emerald-800 dark:text-emerald-300",
      icon: "text-emerald-600 dark:text-emerald-400",
    };
  }
  if (percent >= 35) {
    return {
      bar: "from-amber-300 via-yellow-400 to-amber-500",
      badge: "bg-amber-50 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
      alert: "bg-amber-50 dark:bg-amber-950 border-amber-200 dark:border-amber-800",
      alertText: "text-amber-800 dark:text-amber-300",
      icon: "text-amber-500 dark:text-amber-400",
    };
  }
  return {
    bar: "from-red-400 via-rose-500 to-red-600",
    badge: "bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
    alert: "bg-red-50 dark:bg-red-950 border-red-200 dark:border-red-800",
    alertText: "text-red-800 dark:text-red-300",
    icon: "text-red-500 dark:text-red-400",
  };
}

function StorageTanks() {
  const navigate = useNavigate();
  const { data: tankData, isLoading, error } = useStorageTankDashboard();

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  };

  const formatNumber = (num) => {
    return num?.toLocaleString() || '0';
  };

  if (isLoading) {
    return (
      <div className="min-h-screen w-full bg-slate-50 dark:bg-gray-800 flex items-center justify-center">
        <p className="text-tertiary">Loading tank data...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen w-full bg-slate-50 dark:bg-gray-800 flex items-center justify-center">
        <p className="text-error">Error loading tank data: {error.message}</p>
      </div>
    );
  }

  const tankParameters = {
    tankCode: tankData?.data?.tankCode || "N/A",
    installationDate: tankData?.data?.installationDate ? formatDate(tankData.data.installationDate) : "N/A",
    maxSafeCapacity: `${formatNumber(tankData?.data?.maximumSafeQuantityKg)} KG`,
    location: tankData?.data?.locationDescription || "N/A",
    minSafeQuantity: `${formatNumber(tankData?.data?.minimumSafeQuantityKg)} KG`,
    totalRatedVolume: `${formatNumber(tankData?.data?.capacityKg)} KG`,
  };

  const currentStock = {
    amount: `${formatNumber(tankData?.data?.currentQuantityKg)} KG`,
    percentage: tankData?.data?.fillPercent || 0,
    warning: tankData?.data?.stockAlert || "Stock status normal",
  };
  const fillPercent = Math.max(0, Math.min(100, Number(currentStock.percentage) || 0));
  const stockTone = stockLevelTone(fillPercent);

  const recentReceipts = tankData?.data?.recentReceipts?.map(receipt => ({
    receipt: receipt.receiptNumber,
    supplier: receipt.supplierName,
    quantity: Number(receipt.leakQuantityKg) > 0
      ? `${formatNumber(receipt.netQuantityKg)} KG (leak ${formatNumber(receipt.leakQuantityKg)})`
      : `${formatNumber(receipt.receivedQuantityKg)} KG`,
    date: receipt.receivedAt,
    provisional: receipt.provisional === true || String(receipt.receiptNumber || "").startsWith("OFF-") || String(receipt._id || "").startsWith("local_"),
  })) || [];

  const fillingBatches = tankData?.data?.recentFillingBatches?.map(batch => ({
    batch: batch.batchNumber,
    description: batch.typeName,
    typeName: batch.typeName,
    units: `${batch.cylinderCount} units`,
    quantity: batch.cylinderDescription,
    date: batch.fillingDate,
    provisional: batch.provisional === true || String(batch.batchNumber || "").startsWith("OFF-") || String(batch._id || "").startsWith("local_"),
  })) || [];

  // Column definitions for receipts table
  const receiptColumns = [
    {
      key: "receipt",
      label: "Receipt ID",
      isRowHeader: true,
      className: "px-0 py-1.5 text-left font-bold text-tertiary w-[32%]",
      cellClassName: "px-0 py-2 w-[32%] align-top",
      renderCell: (item) => (
        <div className="flex min-w-0 flex-col">
          <span className="text-[12px] font-bold text-6th-color wrap-break-word">{item.receipt}</span>
          <span className="text-4th-color text-[10px] font-regular">{formatDate(item.date)}</span>
        </div>
      ),
    },
    {
      key: "supplier",
      label: "Supplier",
      className: "px-2 py-1.5 text-left font-bold text-tertiary w-[43%]",
      cellClassName: "px-2 py-2 text-[12px] text-tertiary w-[43%] align-top wrap-break-word",
    },
    {
      key: "quantity",
      label: "Quantity",
      className: "px-2 py-1.5 text-left font-bold text-tertiary w-[25%]",
      cellClassName: "px-2 py-2 text-[12px] font-bold text-BLUE-dark w-[25%] align-top wrap-break-word",
    },
  ];

  // Column definitions for filling batches table
  const batchColumns = [
    {
      key: "batch",
      label: "Batch ID",
      isRowHeader: true,
      className: "px-0 py-1.5 text-left font-bold text-tertiary",
      cellClassName: "px-0 py-2",
      renderCell: (item) => (
        <div className="flex flex-col">
          <span className="text-[12px] font-bold text-6th-color">{item.batch}</span>
          <span className="text-4th-color text-[10px] font-regular">{formatDate(item.date)}</span>
        </div>
      ),
    },
    // {
    //   key: "description",
    //   label: "Description",
    //   className: "px-2 py-1.5 text-left font-bold text-tertiary",
    //   cellClassName: "px-2 py-2 text-[12px] text-tertiary",
    // },
    {
      key: "typeName",
      label: "Type Name",
      className: "px-2 py-1.5 text-left font-bold text-tertiary",
      cellClassName: "px-2 py-2 text-[12px] text-tertiary",
    },
    {
      key: "units",
      label: "Units",
      className: "px-2 py-1.5 text-left font-bold text-tertiary",
      cellClassName: "px-2 py-2 text-[12px] font-bold text-BLUE-dark",
    },
  ];

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-gray-800">
      <div className="w-full px-4 md:px-6 lg:px-8 py-3">
        {/* =========================================
            BREADCRUMB
        ========================================= */}
        <div className="text-xs">
          <span
            onClick={() => navigate("/dashboard")}
            className="cursor-pointer font-medium text-4th-color transition-colors duration-200"
          >
            Dashboard
          </span>

          <span className="mx-1">/</span>

          <span
            onClick={() => navigate("/storage-tanks")}
            className="cursor-pointer font-medium text-4th-color transition-colors duration-200 px-1"
          >
            Storage Tanks
          </span>

          <span className="mx-1">/</span>

          <span>{tankData?.data?.tankName || 'Tank'}</span>
        </div>

        {/* =========================================
            HEADER
        ========================================= */}
        <div className="my-1 flex flex-col gap-3 pb-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className=" text-2xl font-bold tracking-tight text-BLUE-dark">
              {tankData?.data?.tankName || 'Tank'}
            </h1>

            <p className="text-sm text-tertiary">
              Real-time storage telemetry, capacity status, and operational logs
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/lpg-receipts/receive")}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-bg-blue px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#007545]"
            >
              <CirclePlus className="h-4 w-4" strokeWidth={3} />
              Create Receipt
            </button>
          </div>
        </div>

        {/* =========================================
            IMAGE BANNER
        ========================================= */}
        <div className="relative bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-md mb-2 overflow-hidden">
          <img
            src={StorageTanksimage}
            alt="Storage Tank"
            className="w-full h-48 object-cover"
          />
          <div className="absolute bottom-0 left-0 right-0  from-black/60 to-transparent p-4">
            <div className="flex justify-between">
              <h5 className="text-white text-lg font-bold">
                {tankData?.data?.tankName || 'Tank'}
              </h5>
              <p className={`px-3 py-1 text-xs font-semibold rounded-full border ${
                tankData?.data?.tankStatus === 'operational'
                  ? 'bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300 border-green-300 dark:border-green-700'
                  : 'bg-red-100 dark:bg-red-900 text-red-700 dark:text-red-300 border-red-300 dark:border-red-700'
              }`}>
                {tankData?.data?.tankStatusLabel || 'Unknown'}
              </p>
            </div>
          </div>
        </div>

        {/* =========================================
            TANK PARAMETERS + CAPACITY GAUGE
        ========================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 mb-2">
          {/* Tank Parameters */}
          <div className="bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-md px-4 py-3">
            <h3 className="border-b border-slate-100 dark:border-gray-800 py-2 text-[16px] font-bold text-BLUE-dark">
              Tank Parameters
            </h3>

            <div className="grid grid-cols-2 gap-4 py-3">
              <div className="space-y-3">
                <div>
                  <p className="text-[12px] text-tertiary font-semibold text-4th-color">
                    TANK CODE
                  </p>
                  <p className="text-[15px] font-bold text-BLUE-dark">
                    {tankParameters.tankCode}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-tertiary font-semibold text-4th-color">
                    INSTALLATION DATE
                  </p>
                  <p className="text-[15px] font-bold text-BLUE-dark">
                    {tankParameters.installationDate}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-tertiary font-semibold text-4th-color">
                    MAX SAFE CAPACITY
                  </p>
                  <p className="text-[15px] font-bold text-5th-color">
                    {tankParameters.maxSafeCapacity}
                  </p>
                </div>
              </div>
              <div className="space-y-3">
                <div>
                  <p className="text-[12px] text-tertiary font-semibold text-4th-color">
                    LOCATION
                  </p>
                  <p className="text-[15px] font-bold text-BLUE-dark">
                    {tankParameters.location}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-tertiary font-semibold text-4th-color">
                    MIN SAFE QUANTITY
                  </p>
                  <p className="text-[15px] font-bold text-error">
                    {tankParameters.minSafeQuantity}
                  </p>
                </div>
                <div>
                  <p className="text-[12px] text-tertiary font-semibold text-4th-color">
                    TOTAL RATED VOLUME
                  </p>
                  <p className="text-[15px] font-bold text-BLUE-dark">
                    {tankParameters.totalRatedVolume}
                  </p>
                </div>
              </div>
            </div>

            {/* <div className="flex gap-2 mt-4">
              <button className="flex items-center gap-1 text-[13px] font-semibold text-tertiary px-3 py-2 border border-accent-blue rounded hover:bg-blue-50 dark:hover:bg-blue-950 transition">
                <Edit className="w-4 h-4" />
                Edit Tank Specs
              </button>
              <button className="flex items-center gap-1 text-[13px] font-semibold text-tertiary px-3 py-2 border border-accent-blue rounded hover:bg-blue-50 dark:hover:bg-blue-950 transition">
                <History className="w-4 h-4" />
                View Maintenance History
              </button>
            </div> */}
          </div>

          {/* Capacity Level Gauge */}
          <div className="bg-white dark:bg-gray-900 border border-slate-200 dark:border-gray-700 rounded-md px-4 py-3">
            <h3 className="border-b border-slate-100 dark:border-gray-800 py-2 text-[16px] font-bold text-BLUE-dark">
              Capacity Level Gauge
            </h3>

            <div className="mb-4">
              <div className="flex justify-between items-center mb-2">
                <span className="text-[12px] text-tertiary font-semibold">
                  Current Bulk Stock
                </span>
                <span className="text-[12px] font-bold text-slate-700 dark:text-gray-300">
                  {currentStock.amount}
                </span>
              </div>

              <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-gray-800 ring-1 ring-slate-200">
                <div
                  className={`h-full rounded-full bg-linear-to-r shadow-sm transition-all duration-500 ${stockTone.bar}`}
                  style={{ width: `${fillPercent}%` }}
                />
              </div>

              <div className="mt-2 flex items-center justify-between">
                <span className="text-[12px] text-tertiary">0 KG</span>
                <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${stockTone.badge}`}>
                  {fillPercent}% Filled
                </span>
                <span className="text-[12px] text-tertiary">{formatNumber(tankData?.data?.capacityKg)} KG</span>
              </div>

              <div className={`mt-4 flex items-start gap-2 rounded-lg border p-3 ${stockTone.alert}`}>
                <AlertTriangle className={`mt-0.5 h-5 w-5 shrink-0 ${stockTone.icon}`} />
                <p className={`text-[11px] font-medium ${stockTone.alertText}`}>
                  {currentStock.warning}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* =========================================
            RECEIPTS + FILLING BATCHES TABLES
        ========================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 mb-2">
          {/* Recent Bulk LPG Receipts */}
          <section className="min-w-0 overflow-hidden rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 [&_.overflow-x-auto]:overflow-x-hidden! [&_.min-w-300]:min-w-0! [&_.min-w-300]:w-full! [&_table]:w-full! [&_table]:table-fixed">
            <header className="flex items-center justify-between border-b border-slate-100 dark:border-gray-800 px-3 py-2">
              <h3 className="border-b border-slate-100 dark:border-gray-800 py-2 text-[16px] font-bold text-BLUE-dark">
                Recent Bulk LPG Receipts
              </h3>
            </header>

            <GlobalTable
              columns={receiptColumns}
              data={recentReceipts}
              ariaLabel="Recent receipts"
              rowClassName={(item) => (item.provisional ? "sales-offline-row" : "border-b border-slate-100 dark:border-gray-800 last:border-b-0")}
            />
          </section>

          {/* Recent Cylinder Filling Batches */}
         <section className="min-w-0 overflow-hidden rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 [&_.overflow-x-auto]:overflow-x-hidden! [&_.min-w-300]:min-w-0! [&_.min-w-300]:w-full! [&_table]:w-full! [&_table]:table-fixed">
             <header className="flex items-center justify-between border-b border-slate-100 dark:border-gray-800 px-3 py-2">
              <h3 className="border-b border-slate-100 dark:border-gray-800 py-2 text-[16px] font-bold text-BLUE-dark">
                Recent Cylinder Filling Batches
              </h3>
            </header>

            <GlobalTable
              columns={batchColumns}
              data={fillingBatches}
              ariaLabel="Recent filling batches"
              rowClassName={(item) => (item.provisional ? "sales-offline-row" : "border-b border-slate-100 dark:border-gray-800 last:border-b-0")}
            />
          </section>
        </div>
      </div>
    </div>
  );
}

export default StorageTanks;
