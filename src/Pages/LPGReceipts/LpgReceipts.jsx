import { CirclePlus, Eye, Edit3, ChevronDown, Printer, Truck, Weight, Banknote, Clock3 } from "lucide-react";
import { useMemo, useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Tooltip } from "@heroui/react";
import GlobalTable from "../../utils/GlobalTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import { useToast } from "../../utils/GlobalToast";
import { useLpgReceipts, useDeleteLpgReceipt } from "../../queries/lpgReceipts/lpgReceipts.queries";
import { useSuppliers } from "../../queries/suppliers/suppliers.queries";
import { usePermissions } from "../../contexts/PermissionContext";
import { usePrint } from "../../utils/usePrint";


function LpgReceipts() {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const { printContent, printTable, getQRCodeImg } = usePrint();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [supplier, setSupplier] = useState("All");
  const [selectedDate, setSelectedDate] = useState("");
  const [supplierOptions, setSupplierOptions] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, item: null });

  const toast = useToast();

  const { data: receiptsData, isLoading, error } = useLpgReceipts({
    search: query,
    page: currentPage,
    limit: 10,
    ...(supplier !== "All" ? { supplierId: supplier } : {}),
    ...(status === "Confirmed" ? { receiptStatus: "confirmed" } : {}),
    ...(status === "Pending" || status === "Draft" ? { receiptStatus: "pending" } : {}),
    ...(selectedDate ? { date: selectedDate } : {}),
  });

  const deleteMutation = useDeleteLpgReceipt();

  const apiReceipts = receiptsData?.data?.items || [];
  const pagination = receiptsData?.data?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 };
  const { data: suppliersData } = useSuppliers({ search: "", isActive: undefined, page: 1, limit: 100 });
  const suppliersList = suppliersData?.data?.items || [];

  useEffect(() => {
    setSupplierOptions([
      { label: 'All', value: 'All' },
      ...suppliersList.map((s) => ({ label: s.supplierName || s.supplierCode || s.name, value: s._id }))
    ]);
  }, [suppliersList]);

  const mappedReceipts = useMemo(() => apiReceipts.map((r) => {
    const receivedDate = r.receivedAt ? new Date(r.receivedAt) : null;
    const receiptSupplierId = r.supplierId?._id || r.supplierId || r.supplier?._id || "";
    const supplierRecord = suppliersList.find((item) => item._id === receiptSupplierId);

    return {
      _id: r._id,
      receiptNo: r.receiptNumber,
      supplier:
        r.supplierName ||
        r.supplierId?.supplierName ||
        r.supplier?.supplierName ||
        supplierRecord?.supplierName ||
        supplierRecord?.supplierCode ||
        "-",
      date: receivedDate
        ? `${receivedDate.getDate().toString().padStart(2, '0')}/${(receivedDate.getMonth() + 1).toString().padStart(2, '0')}/${receivedDate.getFullYear()}`
        : "",
      receivedDate: receivedDate ? receivedDate.toISOString().slice(0, 10) : "",
      truckReg: r.truckRegistrationNumber,
      quantity: r.receivedQuantityKg,
      leak: Number(r.leakQuantityKg) || 0,
      net: r.netQuantityKg != null
        ? Number(r.netQuantityKg)
        : (Number(r.receivedQuantityKg) || 0) - (Number(r.leakQuantityKg) || 0),
      rate: r.purchaseRatePerKg,
      totalCost: r.totalPurchaseAmount,
      status: r.receiptStatusLabel || (r.receiptStatus === "pending" ? "Pending" : "Confirmed"),
      provisional: r.provisional === true || r.syncStatus === "pending" || r.syncStatus === "failed" || String(r.receiptNumber || "").startsWith("OFF-") || String(r._id || "").startsWith("local_"),
    };
  }), [apiReceipts, suppliersList]);

  

const handlePrintReceipt = (receipt) => {
  const qrData = [
    `Receipt: ${receipt.receiptNo}`,
    `Date: ${receipt.date}`,
    `Supplier: ${receipt.supplier}`,
    `Truck: ${receipt.truckReg}`,
    `Qty: ${receipt.quantity} KG`,
    `Leak: ${receipt.leak || 0} KG`,
    `Tank: ${receipt.net} KG`,
    `Rate: ${receipt.rate}`,
    `Total: ${receipt.totalCost}`,
    `Status: ${receipt.status}`,
  ].join('\n');

  const content = `
    <!-- Top Row: Receipt meta + QR -->
    <div class="receipt-top">
      <div>
        <p style="font-size: 13px; color: #64748b; margin: 0;">
          Receipt <strong style="color: #1e293b;">${receipt.receiptNo}</strong>
          &nbsp;•&nbsp; ${receipt.date}
        </p>
        <p style="font-size: 13px; color: #64748b; margin: 4px 0 0;">
          Status: <strong style="color: #1e293b;">${receipt.status}</strong>
        </p>
      </div>
      ${getQRCodeImg(qrData)}
    </div>

    <!-- Info Cards -->
    <div class="info-grid">

      <!-- Receipt Information -->
      <div class="info-card">
        <h3>Receipt Information</h3>
        <table class="info-table">
          <tr>
            <td>Receipt #</td>
            <td>${receipt.receiptNo}</td>
          </tr>
          <tr>
            <td>Date</td>
            <td>${receipt.date}</td>
          </tr>
          <tr>
            <td>Status</td>
            <td>${receipt.status}</td>
          </tr>
        </table>
      </div>

      <!-- Supplier Information -->
      <div class="info-card">
        <h3>Supplier Information</h3>
        <table class="info-table">
          <tr>
            <td>Supplier</td>
            <td>${receipt.supplier}</td>
          </tr>
          <tr>
            <td>Truck Reg</td>
            <td>${receipt.truckReg}</td>
          </tr>
        </table>
      </div>

    </div>

    <!-- Delivery Details -->
    <div class="delivery-section">
      <h3 style="font-size: 14px; color: #1e293b; margin-bottom: 4px;">Delivery Details</h3>

      <table class="delivery-table">
        <thead>
          <tr>
            <th>Quantity (KG)</th>
            <th>Rate/KG </th>
            <th>Total Cost</th>
          </tr>
        </thead>

        <tbody>
          <tr>
            <td>${receipt.quantity.toLocaleString()}${receipt.leak ? ` (leak ${Number(receipt.leak).toLocaleString()})` : ""}</td>
            <td>${receipt.rate.toLocaleString()}</td>
            <td class="total-cost">${receipt.totalCost.toLocaleString()}</td>
          </tr>
          <tr class="total-row">
            <td colspan="2" style="text-align: right;">Grand Total</td>
            <td> ${receipt.totalCost.toLocaleString()}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;

  printContent({
    title: `LPG Receipt - ${receipt.receiptNo}`,
    content,
  });
};



  const handlePrintAllReceipts = () => {
    const columns = [
      { key: 'receiptNo', label: 'Receipt #' },
      { key: 'supplier', label: 'Supplier Name' },
      { key: 'date', label: 'Date Received' },
      { key: 'truckReg', label: 'Truck Reg #' },
      { key: 'quantity', label: 'Quantity (KG)' },
      { key: 'rate', label: 'Rate/KG ' },
      { key: 'totalCost', label: 'Total Cost ' },
      { key: 'status', label: 'Status' },
    ];

    const data = mappedReceipts.map(receipt => ({
      ...receipt,
      quantity: receipt.quantity.toLocaleString(),
      rate: receipt.rate.toLocaleString(),
      totalCost: ` ${receipt.totalCost.toLocaleString()}`,
    }));

    printTable({
      columns,
      data,
      title: 'LPG Receipts',
      subtitle: `Total: ${mappedReceipts.length} receipts`,
    });
  };

  // Calculate summary statistics
  const summary = receiptsData?.data?.summary || {};
  const summaryStats = {
    thisMonthReceipts: summary.thisMonthReceipts || 0,
    totalQuantity: summary.thisMonthQuantityKg || 0,
    totalCost: summary.thisMonthPurchaseCost || 0,
    pendingReceipts: summary.pendingReceipts || 0,
  };

  const receiptColumns = [
    {
      key: "receiptNo",
      label: "Receipt #",
      isRowHeader: true,
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4",
      renderCell: (item) => (
        <span className="font-bold text-slate-800 dark:text-gray-100 text-[13px]">{item.receiptNo}</span>
      ),
    },
    {
      key: "supplier",
      label: "Supplier Name",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4",
      renderCell: (item) =>
        can("lpg-receipts", "read") ? (
          <button
            type="button"
            onClick={() => navigate(`/lpg-receipts/view/${item._id}`)}
            className="font-semibold text-[#1a56db] dark:text-blue-400 hover:underline text-[13px]"
          >
            {item.supplier}
          </button>
        ) : (
          <span className="font-semibold text-slate-800 dark:text-gray-100 text-[13px]">{item.supplier}</span>
        ),
    },
    {
      key: "date",
      label: "Date Received",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium",
      renderCell: (item) => item.date || "-",
    },
    {
      key: "truckReg",
      label: "Truck Reg #",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium",
    },
    {
      key: "quantity",
      label: "Quantity (KG)",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium",
      renderCell: (item) => (
        <div>
          <div>{Number(item.quantity || 0).toLocaleString()}</div>
          {item.leak > 0 ? (
            <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
              Leak {Number(item.leak).toLocaleString()} · tank {Number(item.net || 0).toLocaleString()}
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: "rate",
      label: "Rate/KG ",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium",
    },
    {
      key: "totalCost",
      label: "Total Cost ",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4",
      renderCell: (item) => (
        <span className="text-slate-900 dark:text-gray-100 font-bold text-[13px]">{item.totalCost.toLocaleString()}</span>
      ),
    },
    {
      key: "status",
      label: "Status",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300",
      cellClassName: "px-4 py-4",
      renderCell: (item) => {
        const statusStyles = {
          Confirmed: "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900",
          Pending: "bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900",
          Draft: "bg-slate-50 dark:bg-gray-800 text-slate-600 dark:text-gray-400 border border-slate-200 dark:border-gray-700",
        };
        return (
          <span
            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusStyles[item.status] || statusStyles.Draft}`}
          >
            {item.status}
          </span>
        );
      },
    },
    {
      key: "actions",
      label: "Actions",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-right pr-6",
      cellClassName: "px-4 py-4 pr-6",
      renderCell: (item) => (
        <div className="flex items-center justify-end gap-3">
          {can("lpg-receipts", "read") && (
            <Tooltip delay={0}>
              <Button
                aria-label={`View ${item.receiptNo}`}
                onClick={() => navigate(`/lpg-receipts/view/${item._id}`)}
                className="text-[#1a56db] dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors bg-transparent min-w-0 px-1"
              >
                <Eye className="h-4 w-4" strokeWidth={2.5} />
              </Button>
              <Tooltip.Content>
                <p>View Receipt</p>
              </Tooltip.Content>
            </Tooltip>
          )}
          {can("lpg-receipts", "update") && (
            <Tooltip delay={0}>
              <Button
                aria-label={`Edit ${item.receiptNo}`}
                onClick={() => navigate(`/lpg-receipts/edit/${item._id}`)}
                className="text-[#008951] dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 transition-colors bg-transparent min-w-0 px-1"
              >
                <Edit3 className="h-4 w-4" strokeWidth={2.5} />
              </Button>
              <Tooltip.Content>
                <p>Update Receipt</p>
              </Tooltip.Content>
            </Tooltip>
          )}
          <Tooltip delay={0}>
            <Button
              aria-label={`Print ${item.receiptNo}`}
              onClick={() => handlePrintReceipt(item)}
              className="text-slate-600 dark:text-gray-400 hover:text-slate-800 dark:hover:text-gray-100 transition-colors bg-transparent min-w-0 px-1"
            >
              <Printer className="h-4 w-4" strokeWidth={2.5} />
            </Button>
            <Tooltip.Content>
              <p>Print Receipt</p>
            </Tooltip.Content>
          </Tooltip>
          {/* <button
            type="button"
            aria-label={`Delete ${item.receiptNo}`}
            onClick={() => setDeleteModal({ isOpen: true, item })}
            className="text-rose-600 dark:text-rose-400 hover:text-rose-800 dark:hover:text-rose-300 transition-colors"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18"/><path d="M8 6v14a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
          </button> */}
        </div>
      ),
    },
  ];

  return (
    <main className="min-h-full bg-[#F8FAFC] dark:bg-gray-950 p-4 sm:p-6 lg:p-8">
      <section>
        {/* Header & Breadcrumbs */}
        <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs">
              <span
                onClick={() => navigate("/dashboard")}
                className="cursor-pointer font-medium text-4th-color transition-colors duration-200"
              >
                Dashboard
              </span>{" "}
              <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
              <span className="font-semibold ">LPG Receipts</span>
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-BLUE-dark">
              LPG Receipts
            </h1>
            <p className="text-sm text-tertiary">
              Track incoming LPG tanker deliveries and receipt records
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrintAllReceipts}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-gray-300 shadow-sm transition hover:bg-slate-50 dark:hover:bg-gray-800"
            >
              <Printer className="h-4 w-4" strokeWidth={2.5} /> Print All
            </button>
            {can("lpg-receipts", "create") && (
            <button
              type="button"
              onClick={() => navigate("/gas-leaks/record")}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2.5 text-sm font-medium text-rose-700 shadow-sm transition hover:bg-rose-50 dark:border-rose-900 dark:bg-gray-900 dark:text-rose-300"
            >
              Gas Leak
            </button>
            )}
            {can("lpg-receipts", "create") && (
            <button
              type="button"
              onClick={() => navigate("/lpg-receipts/receive")}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-bg-blue px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#007545]"
            >
              <CirclePlus className="h-4 w-4" strokeWidth={3} /> Receive LPG
            </button>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-linear-to-br from-blue-50 to-blue-100 dark:from-blue-950/60 dark:to-blue-900/40 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-blue-200/70 dark:bg-blue-800/60 p-2">
                <Truck className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-600 dark:text-gray-400">
                  This Month Receipts
                </p>
                <p className="mt-1 text-2xl font-extrabold text-blue-700 dark:text-blue-300">
                  {summaryStats.thisMonthReceipts} Shipments
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">
                  Total deliveries received
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-linear-to-br from-emerald-50 to-emerald-100 dark:from-emerald-950/60 dark:to-emerald-900/40 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-emerald-200/70 dark:bg-emerald-800/60 p-2">
                <Weight className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-600 dark:text-gray-400">
                  Total Quantity Received
                </p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-300">
                  {summaryStats.totalQuantity.toLocaleString()} KG
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">
                  May 2025 volume
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-gray-700 bg-linear-to-br from-slate-50 to-slate-100 dark:from-gray-800 dark:to-gray-900 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-slate-200/70 dark:bg-gray-700 p-2">
                <Banknote className="h-5 w-5 text-slate-700 dark:text-gray-300" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-600 dark:text-gray-400">
                  Total Purchase Cost
                </p>
                <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-gray-100">
                   {summaryStats.totalCost.toLocaleString()}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">
                  Monthly spend
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-linear-to-br from-amber-50 to-amber-100 dark:from-amber-950/60 dark:to-amber-900/40 p-5 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-amber-200/70 dark:bg-amber-800/60 p-2">
                <Clock3 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-600 dark:text-gray-400">
                  Pending Receipts
                </p>
                <p className="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400">
                  {summaryStats.pendingReceipts}
                </p>
                <p className="mt-1 text-[11px] text-slate-400 dark:text-gray-500">
                  Awaiting confirmation
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="mb-6 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
            <label className="relative flex-1">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 h-2.5 w-2.5 rounded-full border-2 border-slate-300 dark:border-gray-600"></div>
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCurrentPage(1);
                }}
                className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 py-2.5 pl-8 pr-3 text-sm text-slate-700 dark:text-gray-300 outline-none transition placeholder:text-slate-500 dark:placeholder:text-gray-400 focus:border-[#008951] focus:ring-1 focus:ring-[#008951]"
                placeholder="Search by receipt number, supplier, or truck..."
              />
            </label>
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative">
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(event) => {
                    setSelectedDate(event.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none transition focus:border-[#008951] focus:ring-1 focus:ring-[#008951] sm:w-40 lg:w-44"
                />
              </div>
              <div className="relative">
                <select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none focus:border-[#008951] sm:w-40 lg:w-44"
                >
                  <option value="All">Status: All</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Pending">Pending</option>
                  <option value="Draft">Draft</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600 dark:text-gray-400 pointer-events-none" />
              </div>
              <div className="relative">
                <select
                  value={supplier}
                  onChange={(event) => {
                    setSupplier(event.target.value);
                    setCurrentPage(1);
                  }}
                  className="w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none focus:border-[#008951] sm:w-48 lg:w-56"
                >
                  {supplierOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600 dark:text-gray-400 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
          {isLoading ? (
            <div className="flex items-center justify-center p-8">
              <svg className="animate-spin h-6 w-6 text-slate-400 dark:text-gray-500" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            </div>
          ) : error ? (
            <div className="flex items-center justify-center p-8">
              <div className="text-sm text-red-500 dark:text-red-400">Error loading receipts. Please try again.</div>
            </div>
          ) : (
            <GlobalTable
              columns={receiptColumns}
              data={mappedReceipts}
              ariaLabel="LPG Receipts Table"
              className=""
              rowClassName={(item) =>
                item.provisional
                  ? "sales-offline-row border-b border-rose-100 last:border-0 whitespace-nowrap"
                  : "border-b border-slate-100 dark:border-gray-800 last:border-0 hover:bg-slate-50 dark:hover:bg-gray-800 transition-colors"
              }
              emptyContent="No receipts match your search."
              pagination={true}
              rowsPerPage={pagination.limit || 10}
              totalCount={pagination.total}
              page={currentPage}
              onPageChange={(p) => setCurrentPage(p)}
            />
          )}

        </div>

        <DeleteConfirmationModal
          isOpen={deleteModal.isOpen}
          onClose={() => setDeleteModal({ isOpen: false, item: null })}
          onConfirm={async () => {
            if (deleteModal.item) {
              try {
                await deleteMutation.mutateAsync(deleteModal.item._id);
                toast.success(`${deleteModal.item.receiptNo} deleted successfully`);
                setDeleteModal({ isOpen: false, item: null });
              } catch (err) {
                toast.error('Failed to delete receipt. Please try again.');
              }
            }
          }}
          title="Delete LPG Receipt"
          message="Are you sure you want to delete this LPG receipt? This action cannot be undone."
          itemName={deleteModal.item ? `${deleteModal.item.receiptNo} - ${deleteModal.item.supplier}` : ""}
          isDeleting={deleteMutation.isPending}
        />
      </section>
    </main>
  );
}

export default LpgReceipts;
