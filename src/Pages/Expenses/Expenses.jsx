import { Plus, Eye, Edit3, Trash2, ChevronDown, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Tooltip } from "@heroui/react";
import ExpenseMonthTrend from "../../components/Expenses/ExpenseMonthTrend";
import GlobalTable from "../../utils/GlobalTable";
import DeleteConfirmationModal from "../../components/DeleteConfirmationModal";
import {
  useExpenses,
  useDeleteExpense,
} from "../../queries/expenses/expenses.queries";
import { useToast } from "../../utils/GlobalToast";
import { usePermissions } from "../../contexts/PermissionContext";

function isoDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function rangeForPreset(preset) {
  const now = new Date();
  const end = isoDate(now);
  if (preset === "today") return { start: end, end };
  if (preset === "week") {
    const start = new Date(now);
    const weekday = start.getDay();
    const mondayOffset = weekday === 0 ? 6 : weekday - 1;
    start.setDate(start.getDate() - mondayOffset);
    return { start: isoDate(start), end };
  }
  if (preset === "month") {
    return { start: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), end };
  }
  if (preset === "year") {
    return { start: isoDate(new Date(now.getFullYear(), 0, 1)), end };
  }
  return { start: "", end: "" };
}

const DATE_PRESETS = [
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
  { id: "year", label: "This Year" },
];

function formatDisplayDate(value) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function Expenses() {
  const navigate = useNavigate();
  const toast = useToast();
  const { can } = usePermissions();

  const initialRange = rangeForPreset("month");
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [methodFilter, setMethodFilter] = useState("All");
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [currentPage, setCurrentPage] = useState(1);
  const [deleteModal, setDeleteModal] = useState({ isOpen: false, item: null });

  const dateRangeInvalid = Boolean(startDate && endDate && startDate > endDate);
  const activePreset = DATE_PRESETS.find((preset) => {
    const range = rangeForPreset(preset.id);
    return range.start === startDate && range.end === endDate;
  })?.id || "";

  const { data: expensesResponse, isLoading, error } = useExpenses({
    search: query || undefined,
    expenseCategoryId: categoryFilter === "All" ? undefined : categoryFilter,
    expenseStatus: statusFilter === "All" ? undefined : statusFilter,
    paymentMethod: methodFilter === "All" ? undefined : methodFilter,
    startDate: !dateRangeInvalid && startDate ? startDate : undefined,
    endDate: !dateRangeInvalid && endDate ? endDate : undefined,
    page: currentPage,
    limit: 10,
  });

  const deleteMutation = useDeleteExpense();

  const expenses = expensesResponse?.data?.items || [];
  const pagination = expensesResponse?.data?.pagination || { total: 0, page: 1, limit: 10, totalPages: 1 };
  const summary = expensesResponse?.data?.summary || {};
  const trend = expensesResponse?.data?.trend;
  const meta = expensesResponse?.data?.meta || {};

  const categories = meta.categories || [];
  const statuses = meta.statuses || [];
  const paymentMethods = meta.paymentMethods || [];
  const totalAmount = summary.totalAmount ?? summary.thisMonthTotalAmount ?? 0;
  const paidAmount = summary.paidAmount ?? 0;
  const pendingAmount = summary.pendingAmount ?? 0;
  const paidCount = summary.paidCount ?? 0;
  const pendingCount = summary.pendingCount ?? 0;
  const recordCount = summary.totalCount ?? summary.thisMonthCount ?? 0;
  const periodDetail = dateRangeInvalid
    ? "End date is before the start date"
    : startDate || endDate
      ? `${formatDisplayDate(startDate) || "Any start"} – ${formatDisplayDate(endDate) || "Any end"}`
      : "All recorded expenses";
  const hasFilters = Boolean(
    query || categoryFilter !== "All" || statusFilter !== "All" || methodFilter !== "All" || startDate || endDate
  );

  const applyPreset = (preset) => {
    const range = rangeForPreset(preset);
    setStartDate(range.start);
    setEndDate(range.end);
    setCurrentPage(1);
  };

  const clearFilters = () => {
    setQuery("");
    setCategoryFilter("All");
    setStatusFilter("All");
    setMethodFilter("All");
    setStartDate("");
    setEndDate("");
    setCurrentPage(1);
  };

  const formatMoney = (amount) => `Rs. ${Number(amount || 0).toLocaleString()}`;
  const selectClass = "w-full appearance-none rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 pl-3 pr-10 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none focus:border-[#008951]";
  const fieldClass = "w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none focus:border-[#008951] focus:ring-1 focus:ring-[#008951]";

  const filteredExpenses = useMemo(() => expenses.map((expense) => ({
    ...expense,
    provisional: expense.provisional === true || String(expense.expenseNumber || "").startsWith("OFF-") || String(expense._id || "").startsWith("local_"),
  })), [expenses]);

  const getStatusBadgeStyle = (status) => {
    switch (status) {
      case "paid":
        return "bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900";
      case "pending":
        return "bg-amber-50 dark:bg-amber-950 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-900";
      default:
        return "bg-slate-50 dark:bg-gray-800 text-slate-600 dark:text-gray-400 border border-slate-200 dark:border-gray-700";
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.item) return;
    try {
      await deleteMutation.mutateAsync(deleteModal.item._id);
      toast.success(`Expense ${deleteModal.item.expenseNumber} deleted successfully`);
      setDeleteModal({ isOpen: false, item: null });
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to delete expense. Please try again.");
    }
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return "-";
    return `${d.getDate().toString().padStart(2, "0")}/${(d.getMonth() + 1).toString().padStart(2, "0")}/${d.getFullYear()}`;
  };

  const expenseColumns = [
    {
      key: "expenseNumber",
      label: "Expense #",
      isRowHeader: true,
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className="font-bold text-slate-800 dark:text-gray-100 text-[13px]">{item.expenseNumber}</span>
      ),
    },
    {
      key: "expenseDate",
      label: "Date",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium text-nowrap whitespace-nowrap",
      renderCell: (item) => formatDate(item.expenseDate),
    },
    {
      key: "categoryName",
      label: "Category",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className="inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 border border-blue-100 dark:border-blue-900">
          {item.categoryName || "-"}
        </span>
      ),
    },
    {
      key: "expenseDescription",
      label: "Description",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className="truncate max-w-48 block" title={item.expenseDescription}>
          {item.expenseDescription || "-"}
        </span>
      ),
    },
    {
      key: "expenseAmount",
      label: "Amount (Rs.)",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className="text-slate-900 dark:text-gray-100 font-bold text-[13px]">
          Rs. {(item.expenseAmount || 0).toLocaleString()}
        </span>
      ),
    },
    {
      key: "paymentMethodLabel",
      label: "Method",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium text-nowrap whitespace-nowrap",
      renderCell: (item) => item.paymentMethodLabel || "-",
    },
    {
      key: "paidFromAccountName",
      label: "Account",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className="truncate max-w-40 block" title={item.paidFromAccountName}>
          {item.paidFromAccountName || "-"}
        </span>
      ),
    },
    {
      key: "expenseStatus",
      label: "Status",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${getStatusBadgeStyle(item.expenseStatus)}`}>
          {item.expenseStatusLabel || item.expenseStatus || "-"}
        </span>
      ),
    },
    {
      key: "approvedByName",
      label: "Approved By",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap",
      cellClassName: "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <span className={!item.approvedByName ? "text-slate-400 dark:text-gray-500 italic" : ""}>
          {item.approvedByName || "—"}
        </span>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      className: "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 text-nowrap whitespace-nowrap pr-6",
      cellClassName: "px-4 py-4 pr-6 text-nowrap whitespace-nowrap",
      renderCell: (item) => (
        <div className="flex items-center gap-2">
          {can("expenses", "read") && (
            <Tooltip delay={0}>
              <Button
                aria-label={`View ${item.expenseNumber}`}
                onClick={() => navigate(`/expenses/view/${item._id}`)}
                className="flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950 px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900 transition-colors"
              >
                <Eye className="h-3.5 w-3.5" strokeWidth={2.5} />
              </Button>
              <Tooltip.Content>
                <p>View Expense</p>
              </Tooltip.Content>
            </Tooltip>
          )}
          {can("expenses", "update") && (
            <Tooltip delay={0}>
              <Button
                aria-label={`Edit ${item.expenseNumber}`}
                onClick={() => navigate(`/expenses/edit/${item._id}`)}
                className="flex items-center gap-1 rounded-md bg-emerald-50 dark:bg-emerald-950 px-2.5 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900 transition-colors"
              >
                <Edit3 className="h-3.5 w-3.5" strokeWidth={2.5} />
              </Button>
              <Tooltip.Content>
                <p>Update Expense</p>
              </Tooltip.Content>
            </Tooltip>
          )}
          {can("expenses", "delete") && (
            <Tooltip delay={0}>
              <Button
                aria-label={`Delete ${item.expenseNumber}`}
                onClick={() => setDeleteModal({ isOpen: true, item })}
                className="flex items-center gap-1 rounded-md bg-red-50 dark:bg-red-950 px-2.5 py-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={2.5} />
              </Button>
              <Tooltip.Content>
                <p>Delete Expense</p>
              </Tooltip.Content>
            </Tooltip>
          )}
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
                className="cursor-pointer font-medium text-slate-400 dark:text-gray-500 hover:text-slate-600 dark:hover:text-gray-400 transition-colors duration-200"
              >
                Dashboard
              </span>{" "}
              <span className="px-1 text-slate-400 dark:text-gray-500">/</span>{" "}
              <span className="font-semibold text-slate-700 dark:text-gray-300">Expenses</span>
            </p>
            <h1 className="mt-2 text-[28px] font-bold tracking-tight text-slate-900 dark:text-gray-100">
              Expenses
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
              Track and manage plant operational expenses and payments
            </p>
          </div>
          {can("expenses", "create") && (
          <button
            type="button"
            onClick={() => navigate("/expenses/add")}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#008951] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#007545]"
          >
            <Plus className="h-4 w-4" strokeWidth={3} /> Add Expense
          </button>
          )}
        </div>

        <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Period Total", value: formatMoney(totalAmount), detail: periodDetail, valueClass: "text-blue-600 dark:text-blue-400" },
            { label: "Paid", value: formatMoney(paidAmount), detail: `${paidCount} paid expenses`, valueClass: "text-[#008951] dark:text-emerald-400" },
            { label: "Pending", value: formatMoney(pendingAmount), detail: `${pendingCount} awaiting payment`, valueClass: "text-amber-600 dark:text-amber-400" },
            { label: "Records", value: recordCount.toLocaleString(), detail: "In the selected period", valueClass: "text-slate-900 dark:text-gray-100" },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-5 py-4 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-gray-400">{card.label}</p>
              <p className={`mt-2 text-2xl font-bold tracking-tight ${card.valueClass}`}>{card.value}</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">{card.detail}</p>
            </div>
          ))}
        </div>

        <ExpenseMonthTrend trend={trend} isLoading={isLoading} />

        <div className="mb-6 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {DATE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    activePreset === preset.id
                      ? "bg-[#008951] text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasFilters}
              className="inline-flex w-fit items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-gray-700 px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-gray-300 transition hover:bg-slate-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:text-slate-300 dark:disabled:text-gray-600"
            >
              <X className="h-3.5 w-3.5" /> Clear filters
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-gray-500" />
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setCurrentPage(1);
                }}
                className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 py-2.5 pl-9 pr-3 text-sm text-slate-700 dark:text-gray-300 outline-none transition placeholder:text-slate-400 dark:placeholder:text-gray-500 focus:border-[#008951] focus:ring-1 focus:ring-[#008951]"
                placeholder="Search number, description, or payee..."
              />
            </label>
            <div className="relative">
              <select
                value={categoryFilter}
                onChange={(event) => {
                  setCategoryFilter(event.target.value);
                  setCurrentPage(1);
                }}
                className={selectClass}
                aria-label="Category"
              >
                <option value="All">Category: All</option>
                {categories.map((cat) => (
                  <option key={cat._id} value={cat._id}>{cat.categoryName}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            </div>
            <div className="relative">
              <select
                value={statusFilter}
                onChange={(event) => {
                  setStatusFilter(event.target.value);
                  setCurrentPage(1);
                }}
                className={selectClass}
                aria-label="Status"
              >
                <option value="All">Status: All</option>
                {statuses.map((status) => (
                  <option key={status.value} value={status.value}>{status.label}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            </div>
            <div className="relative">
              <select
                value={methodFilter}
                onChange={(event) => {
                  setMethodFilter(event.target.value);
                  setCurrentPage(1);
                }}
                className={selectClass}
                aria-label="Payment method"
              >
                <option value="All">Method: All</option>
                {paymentMethods.map((method) => (
                  <option key={method.value} value={method.value}>{method.label}</option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            </div>
          </div>
          <div className="mt-3 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">From</span>
              <input
                type="date"
                value={startDate}
                max={endDate || undefined}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  setCurrentPage(1);
                }}
                className={fieldClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-gray-500">To</span>
              <input
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(event) => {
                  setEndDate(event.target.value);
                  setCurrentPage(1);
                }}
                className={fieldClass}
              />
            </label>
          </div>
          {dateRangeInvalid && (
            <p className="mt-3 text-xs font-medium text-red-500">End date must be on or after the start date.</p>
          )}
        </div>

        {/* Table */}
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-gray-400">
              Loading expenses...
            </div>
          ) : error ? (
            <div className="p-8 text-center text-sm text-red-500 dark:text-red-400">
              Error loading expenses. Please try again.
            </div>
          ) : (
            <GlobalTable
              columns={expenseColumns}
              data={filteredExpenses}
              ariaLabel="Expenses Table"
              className=""
              rowClassName={(item) => (item.provisional
                ? "sales-offline-row"
                : "border-b border-slate-100 dark:border-gray-800 last:border-0 hover:bg-slate-50 dark:hover:bg-gray-800 transition-colors")}
              emptyContent="No expenses match your search."
              pagination={true}
              rowsPerPage={pagination.limit || 10}
              totalCount={pagination.total}
              page={currentPage}
              onPageChange={setCurrentPage}
            />
          )}
        </div>
      </section>

      <DeleteConfirmationModal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, item: null })}
        onConfirm={handleDeleteConfirm}
        title="Delete Expense"
        message="Are you sure you want to delete this expense? This action cannot be undone."
        itemName={
          deleteModal.item
            ? `${deleteModal.item.expenseNumber} – ${deleteModal.item.expenseDescription || ""}`
            : ""
        }
        isDeleting={deleteMutation.isPending}
      />
    </main>
  );
}

export default Expenses;
