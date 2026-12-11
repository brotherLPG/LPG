import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  Droplets,
  Info,
  ShoppingCart,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import SearchableCustomerSelect from "../../components/SearchableCustomerSelect";
import SummaryChart from "./SummaryChart";
import { useBusinessSummary, useSummaryTransactions } from "../../queries/summary/summary.queries";

const PRESETS = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "quarter", label: "This quarter" },
  { id: "year", label: "This year" },
];

const DRILL_TITLES = {
  sales: "Sales and returns",
  profit: "Gross profit",
  receipts: "LPG receipts",
  expenses: "Expenses",
  collections: "Customer collections",
};

function readFilters(params) {
  return {
    preset: params.get("preset") || "month",
    from: params.get("from") || "",
    to: params.get("to") || "",
    month: params.get("month") || "",
    year: params.get("year") || "",
    customerId: params.get("customerId") || "",
    storageTankId: params.get("storageTankId") || "",
    cylinderTypeId: params.get("cylinderTypeId") || "",
    compare: params.get("compare") || "previous",
    groupBy: params.get("groupBy") || "auto",
  };
}

function toSearchParams(filters) {
  const params = new URLSearchParams();
  params.set("preset", filters.preset || "month");
  params.set("compare", filters.compare || "previous");
  params.set("groupBy", filters.groupBy || "auto");
  if (filters.preset === "custom") {
    if (filters.from) params.set("from", filters.from);
    if (filters.to) params.set("to", filters.to);
  }
  if (filters.preset === "month" && filters.month) params.set("month", filters.month);
  if (filters.preset === "year" && filters.year) params.set("year", filters.year);
  if (filters.customerId) params.set("customerId", filters.customerId);
  if (filters.storageTankId) params.set("storageTankId", filters.storageTankId);
  if (filters.cylinderTypeId) params.set("cylinderTypeId", filters.cylinderTypeId);
  return params;
}

function apiParams(filters) {
  return Object.fromEntries(toSearchParams(filters).entries());
}

function formatWhen(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function compactMoney(value) {
  const amount = Number(value) || 0;
  const abs = Math.abs(amount);
  if (abs >= 1000000) return `${amount < 0 ? "-" : ""}${(abs / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${amount < 0 ? "-" : ""}${Math.round(abs / 1000)}k`;
  return String(Math.round(amount));
}

function compactKg(value) {
  return `${Math.round(Number(value) || 0)}`;
}

function Comparison({ metric }) {
  const previous = metric.previousFormattedAmount || metric.previousFormattedQuantity;
  const delta = metric.deltaFormatted;
  if (metric.previousAmount == null && metric.previousQuantityKg == null) {
    return <p className="text-xs text-slate-500 dark:text-gray-400">Comparison off</p>;
  }
  if (!metric.percentAvailable) {
    return (
      <p className="text-xs text-slate-500 dark:text-gray-400">
        Previous {previous || "0"}. {delta ? `Change ${delta}. ` : ""}Percentage unavailable.
      </p>
    );
  }
  const down = metric.changePercent < 0;
  const TrendIcon = down ? TrendingDown : TrendingUp;
  const sign = metric.changePercent > 0 ? "+" : "";
  return (
    <p className={`flex items-center gap-1 text-xs font-semibold ${down ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}`}>
      <TrendIcon className="h-3.5 w-3.5" />
      {sign}{metric.changePercent}% vs previous period
    </p>
  );
}

function Summary() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = useMemo(() => readFilters(searchParams), [searchParams]);
  const appliedKey = searchParams.toString();
  const [draft, setDraft] = useState(applied);
  const [draftKey, setDraftKey] = useState(appliedKey);
  if (draftKey !== appliedKey) {
    setDraftKey(appliedKey);
    setDraft(applied);
  }
  const [filterError, setFilterError] = useState("");
  const [drill, setDrill] = useState(null);

  useEffect(() => {
    if (!searchParams.get("preset")) {
      setSearchParams(toSearchParams(readFilters(searchParams)), { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const summaryQuery = useBusinessSummary(apiParams(applied));
  const report = summaryQuery.data?.data;
  const drillParams = drill
    ? { ...apiParams(applied), metric: drill.metric, page: drill.page, limit: 20 }
    : null;
  const drillQuery = useSummaryTransactions(drillParams || {}, { enabled: Boolean(drill) });
  const drillData = drillQuery.data?.data;

  const yearOptions = useMemo(() => {
    const current = new Date().getFullYear();
    const years = [];
    for (let year = current; year >= current - 5; year -= 1) years.push(String(year));
    if (draft.year && !years.includes(draft.year)) years.unshift(draft.year);
    return years;
  }, [draft.year]);

  const commitFilters = (next) => {
    if (next.preset === "custom" && (!next.from || !next.to)) {
      setDraft(next);
      setFilterError(next.from || next.to ? "Choose both dates for a custom range." : "");
      return;
    }
    if (next.preset === "custom" && next.from > next.to) {
      setDraft(next);
      setFilterError("The end date is before the start date.");
      return;
    }
    setFilterError("");
    setDraft(next);
    setDrill(null);
    setSearchParams(toSearchParams(next));
  };

  const applyFilters = () => {
    commitFilters(draft);
  };

  const resetFilters = () => {
    const next = readFilters(new URLSearchParams());
    setFilterError("");
    setDraft(next);
    setDrill(null);
    setSearchParams(toSearchParams(next));
  };

  const openDrill = (metric) => {
    if (!report?.drilldown?.[metric]) return;
    setDrill({ metric, page: 1 });
  };

  if (summaryQuery.isLoading && !report) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-slate-50 dark:bg-gray-800">
        <p className="text-slate-500 dark:text-gray-400">Loading business summary...</p>
      </div>
    );
  }

  if (summaryQuery.isError && !report) {
    return (
      <div className="flex min-h-screen w-full flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-gray-800">
        <p className="text-red-600 dark:text-red-400">
          {summaryQuery.error?.response?.data?.message || "The summary could not be loaded."}
        </p>
        <button type="button" onClick={() => summaryQuery.refetch()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
          Try again
        </button>
      </div>
    );
  }

  const kpis = report?.kpis || {};
  const scope = report?.scope;
  const cards = [
    {
      key: "sales",
      metricKey: "totalSales",
      label: "Total Sales",
      value: kpis.totalSales?.formattedAmount || "Rs. 0",
      icon: ShoppingCart,
      cardClass: "bg-[#EEF4FF] dark:bg-blue-950",
      iconClass: "bg-[#2563EB] text-white",
      valueClass: "text-[#1E3A8A] dark:text-blue-300",
      extra: kpis.totalSales ? `Collections ${kpis.totalSales.collectionsFormatted || "Rs. 0"}` : "",
      note: scope?.metrics?.sales?.note,
    },
    {
      key: "receipts",
      metricKey: "totalLpgReceived",
      label: "Total LPG Received",
      value: kpis.totalLpgReceived?.formattedQuantity || "0 kg",
      icon: Droplets,
      cardClass: "bg-[#ECFEFF] dark:bg-cyan-950",
      iconClass: "bg-[#0891B2] text-white",
      valueClass: "text-[#155E75] dark:text-cyan-300",
      extra: kpis.totalLpgReceived
        ? `${kpis.totalLpgReceived.formattedTon || ""} · Purchase ${kpis.totalLpgReceived.purchaseFormatted || "Rs. 0"} on receipt date`
        : "",
      note: scope?.metrics?.lpgReceived?.note,
    },
    {
      key: "expenses",
      metricKey: "totalExpenses",
      label: "Total Expenses",
      value: kpis.totalExpenses?.formattedAmount || "Rs. 0",
      icon: Wallet,
      cardClass: "bg-[#FFF7ED] dark:bg-orange-950",
      iconClass: "bg-[#F97316] text-white",
      valueClass: "text-[#9A3412] dark:text-orange-300",
      note: scope?.metrics?.expenses?.note,
    },
    {
      key: "profit",
      metricKey: "grossProfit",
      label: "Gross Profit",
      value: kpis.grossProfit?.display || kpis.grossProfit?.formattedAmount || "Rs. 0",
      icon: TrendingUp,
      cardClass: "bg-[#ECFDF5] dark:bg-emerald-950",
      iconClass: "bg-[#16A34A] text-white",
      valueClass: "text-[#166534] dark:text-green-300",
      extra: kpis.grossProfit?.costStatus === "unavailable"
        ? "Cost data unavailable"
        : `COGS ${kpis.grossProfit?.formattedCogs || "Rs. 0"} · Margin ${kpis.grossProfit?.marginPercent == null ? "—" : `${kpis.grossProfit.marginPercent}%`}`,
      note: kpis.grossProfit?.costStatus === "incomplete"
        ? `Incomplete. Cost coverage ${kpis.grossProfit.coveragePercent}% of gas sales.`
        : scope?.metrics?.grossProfit?.note,
    },
  ];

  const customers = report?.options?.customers || [];
  const profitAfter = report?.profitAfterOperatingExpenses;

  return (
    <div className="min-h-screen w-full bg-slate-50 dark:bg-gray-800">
      <div className="w-full px-4 py-6 md:px-6 lg:px-8">
        <p className="mb-1 text-sm text-slate-400 dark:text-gray-500">Brother LPG / Summary</p>
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-[28px] font-bold tracking-tight text-slate-800 dark:text-gray-100">Business Summary</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">
              {report?.period?.label || "This month"}
              {report?.period?.inProgress ? " · in progress" : ""}
              {report?.comparison?.mode && report.comparison.mode !== "off" ? ` · compared with ${report.comparison.label}` : ""}
            </p>
          </div>
          <p className="text-xs text-slate-400 dark:text-gray-500">Asia/Karachi · {report?.currency || "PKR"} · {scope?.branch?.name || "Brother LPG Plant"}</p>
        </div>

        <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-900">
          <div className="mb-3 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => commitFilters({
                  ...draft,
                  preset: preset.id,
                  month: "",
                  year: "",
                  from: "",
                  to: "",
                })}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                  draft.preset === preset.id && !(preset.id === "month" && draft.month) && !(preset.id === "year" && draft.year)
                    ? "bg-[#2563EB] text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-gray-800 dark:text-gray-300"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Month
              <input
                type="month"
                value={draft.month}
                onChange={(event) => commitFilters({
                  ...draft,
                  preset: "month",
                  month: event.target.value,
                  year: "",
                  from: "",
                  to: "",
                })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Full year
              <select
                value={draft.preset === "year" ? draft.year : ""}
                onChange={(event) => commitFilters({
                  ...draft,
                  preset: "year",
                  year: event.target.value,
                  month: "",
                  from: "",
                  to: "",
                })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="">This year</option>
                {yearOptions.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              From
              <input
                type="date"
                value={draft.from}
                onChange={(event) => commitFilters({ ...draft, preset: "custom", from: event.target.value, month: "", year: "" })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              To
              <input
                type="date"
                value={draft.to}
                onChange={(event) => commitFilters({ ...draft, preset: "custom", to: event.target.value, month: "", year: "" })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              />
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Customer
              <div className="mt-1">
                <SearchableCustomerSelect
                  customers={customers}
                  value={draft.customerId}
                  onChange={(customer) => commitFilters({ ...draft, customerId: customer?._id ? String(customer._id) : "" })}
                  placeholder="All customers"
                />
              </div>
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Branch
              <select disabled value="plant" className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100">
                <option value="plant">Brother LPG Plant</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Warehouse
              <select
                value={draft.storageTankId}
                onChange={(event) => commitFilters({ ...draft, storageTankId: event.target.value })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="">All storage tanks</option>
                {(report?.options?.storageTanks || []).map((tank) => (
                  <option key={tank._id} value={tank._id}>{tank.label}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Cylinder type
              <select
                value={draft.cylinderTypeId}
                onChange={(event) => commitFilters({ ...draft, cylinderTypeId: event.target.value })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="">All cylinder types</option>
                {(report?.options?.cylinderTypes || []).map((type) => (
                  <option key={type._id} value={type._id}>
                    {type.typeName}{type.capacityKg ? ` · ${type.capacityKg} kg` : ""}{type.isActive ? "" : " (inactive)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Comparison
              <select
                value={draft.compare}
                onChange={(event) => commitFilters({ ...draft, compare: event.target.value })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="previous">Previous period</option>
                <option value="yoy">Same period last year</option>
                <option value="off">Off</option>
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-500 dark:text-gray-400">
              Chart grouping
              <select
                value={draft.groupBy}
                onChange={(event) => commitFilters({ ...draft, groupBy: event.target.value })}
                className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <option value="auto">Automatic</option>
                <option value="day">Daily</option>
                <option value="week">Weekly</option>
                <option value="month">Monthly</option>
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={applyFilters} className="rounded-xl bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white">Apply</button>
            <button type="button" onClick={resetFilters} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 dark:border-gray-700 dark:text-gray-300">Reset</button>
            {filterError ? <p className="text-sm text-red-600">{filterError}</p> : null}
            {summaryQuery.isFetching ? (
              <p className="text-sm font-medium text-blue-600">Updating from the latest filter…</p>
            ) : null}
            {summaryQuery.isError ? (
              <p className="text-sm text-red-600">{summaryQuery.error?.response?.data?.message || "The latest filters could not be loaded."}</p>
            ) : null}
          </div>
        </section>

        {kpis.grossProfit?.costStatus === "incomplete" ? (
          <p className="mb-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-200">
            Gross profit is incomplete. Cost covers {kpis.grossProfit.coveragePercent}% of gas sales. Uncosted sales are left out of profit and are not treated as zero cost.
          </p>
        ) : null}

        <div className={`mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4 ${summaryQuery.isFetching ? "opacity-60" : ""}`}>
          {cards.map((card) => {
            const metric = kpis[card.metricKey] || {};
            const Icon = card.icon;
            const enabled = Boolean(report?.drilldown?.[card.key]);
            return (
              <button
                key={card.key}
                type="button"
                onClick={() => openDrill(card.key)}
                disabled={!enabled}
                className={`group relative rounded-2xl px-5 py-4 text-left ${card.cardClass} ${enabled ? "cursor-pointer" : "cursor-default"}`}
              >
                <span className="absolute right-3 top-3 text-slate-400" title={metric.tooltip || ""}>
                  <Info className="h-4 w-4" />
                </span>
                <span className={`mb-3 flex h-11 w-11 items-center justify-center rounded-full ${card.iconClass}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <p className="text-sm font-medium text-slate-500 dark:text-gray-400">{card.label}</p>
                <p className={`mt-1 text-2xl font-bold ${card.valueClass}`}>{card.value}</p>
                <div className="mt-2">
                  <Comparison metric={metric} />
                </div>
                {card.extra ? <p className="mt-2 text-xs text-slate-500 dark:text-gray-400">{card.extra}</p> : null}
                {card.note ? <p className="mt-1 text-xs font-medium text-slate-600 dark:text-gray-300">{card.note}</p> : null}
              </button>
            );
          })}
        </div>

        {profitAfter ? (
          <div className="mb-4 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-gray-700 dark:bg-gray-900">
            <p className="text-sm font-semibold text-slate-700 dark:text-gray-200">{profitAfter.label}</p>
            {profitAfter.available ? (
              <>
                <p className="mt-1 text-2xl font-bold text-slate-800 dark:text-gray-100">{profitAfter.formattedAmount}</p>
                <Comparison metric={profitAfter} />
                <p className="mt-1 text-xs text-slate-500 dark:text-gray-400">{profitAfter.note}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-500 dark:text-gray-400">{profitAfter.reason}</p>
            )}
          </div>
        ) : null}

        <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-2">
          <SummaryChart
            title="Sales, cost, profit, and expenses"
            subtitle={report?.period?.label}
            points={report?.trend || []}
            series={[
              { key: "sales", label: "Sales", color: "#2563EB" },
              { key: "cogs", label: "COGS", color: "#F59E0B" },
              { key: "grossProfit", label: "Gross profit", color: "#16A34A" },
              { key: "expenses", label: "Expenses", color: "#EF4444" },
            ]}
            formatValue={compactMoney}
            emptyLabel="No monetary activity in this period."
          />
          <SummaryChart
            title="LPG received"
            subtitle="Kilograms on the receipt date. Not mixed with money."
            points={report?.lpgTrend || []}
            series={[{ key: "quantityKg", label: "Kilograms", color: "#0891B2" }]}
            formatValue={compactKg}
            emptyLabel="No confirmed LPG receipts in this period."
          />
        </div>

        <div className="mb-4 grid grid-cols-1 gap-3 xl:grid-cols-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900 xl:col-span-2">
            <h2 className="text-base font-bold text-slate-800 dark:text-gray-100">Sales by cylinder type</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-slate-400">
                  <tr>
                    <th className="py-2 font-medium">Type</th>
                    <th className="py-2 font-medium">Qty</th>
                    <th className="py-2 font-medium">Net sales</th>
                    <th className="py-2 font-medium">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {(report?.cylinderBreakdown || []).length === 0 ? (
                    <tr><td colSpan="4" className="py-4 text-slate-500">No cylinder sales in this period.</td></tr>
                  ) : report.cylinderBreakdown.map((row) => (
                    <tr key={row.cylinderTypeId || row.cylinderName} className="border-t border-slate-100 dark:border-gray-800">
                      <td className="py-2 text-slate-700 dark:text-gray-200">{row.cylinderName}</td>
                      <td className="py-2">{row.quantity}</td>
                      <td className="py-2">{row.formattedNetSales}</td>
                      <td className="py-2">{row.costStatus === "unavailable" ? "Cost data unavailable" : row.formattedGrossProfit}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-gray-700 dark:bg-gray-900 xl:col-span-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-800 dark:text-gray-100">Top 5 customers by gross profit</h2>
                <p className="text-xs text-slate-400">Ranked by profit amount. Tied customers stay in customer-id order.</p>
              </div>
              {report?.topCustomers?.incomplete ? (
                <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">Ranking incomplete</span>
              ) : null}
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs text-slate-400">
                  <tr>
                    <th className="py-2 font-medium">#</th>
                    <th className="py-2 font-medium">Customer</th>
                    <th className="py-2 font-medium">Net sales</th>
                    <th className="py-2 font-medium">COGS</th>
                    <th className="py-2 font-medium">Gross profit</th>
                    <th className="py-2 font-medium">Margin</th>
                    <th className="py-2 font-medium">Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {(report?.topCustomers?.items || []).length === 0 ? (
                    <tr><td colSpan="7" className="py-4 text-slate-500">No customer sales in this period.</td></tr>
                  ) : report.topCustomers.items.map((row) => (
                    <tr
                      key={row.customerId}
                      className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-gray-800 dark:hover:bg-gray-800"
                      onClick={() => row.href && navigate(row.href)}
                    >
                      <td className="py-2">{row.rank}</td>
                      <td className="py-2 font-medium text-slate-800 dark:text-gray-100">{row.customerName}</td>
                      <td className="py-2">{row.formattedNetSales}</td>
                      <td className="py-2">{row.formattedCogs || "—"}</td>
                      <td className="py-2">{row.costStatus === "unavailable" ? "Cost data unavailable" : row.formattedGrossProfit}</td>
                      <td className="py-2">{row.marginPercent == null ? "—" : `${row.marginPercent}%`}</td>
                      <td className="py-2">{row.quantity}</td>
                    </tr>
                  ))}
                  {report?.topCustomers?.selected && !(report.topCustomers.items || []).some((row) => row.customerId === report.topCustomers.selected.customerId) ? (
                    <tr className="border-t border-slate-100 bg-blue-50 dark:border-gray-800 dark:bg-blue-950" onClick={() => navigate(report.topCustomers.selected.href)}>
                      <td className="py-2">{report.topCustomers.selected.rank}</td>
                      <td className="py-2 font-medium">{report.topCustomers.selected.customerName}</td>
                      <td className="py-2">{report.topCustomers.selected.formattedNetSales}</td>
                      <td className="py-2">{report.topCustomers.selected.formattedCogs || "—"}</td>
                      <td className="py-2">{report.topCustomers.selected.formattedGrossProfit || "Cost data unavailable"}</td>
                      <td className="py-2">{report.topCustomers.selected.marginPercent == null ? "—" : `${report.topCustomers.selected.marginPercent}%`}</td>
                      <td className="py-2">{report.topCustomers.selected.quantity}</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300">
          <summary className="cursor-pointer font-semibold text-slate-800 dark:text-gray-100">How these numbers are calculated</summary>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            {(report?.methodology || []).map((line) => <li key={line}>{line}</li>)}
          </ul>
        </details>
      </div>

      {drill ? (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40" onClick={() => setDrill(null)}>
          <aside className="h-full w-full max-w-3xl overflow-y-auto bg-white p-5 shadow-2xl dark:bg-gray-900" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-800 dark:text-gray-100">{DRILL_TITLES[drill.metric]}</h2>
                <p className="text-xs text-slate-500">{report?.period?.label}. {drillData?.scopeNote}</p>
              </div>
              <button type="button" onClick={() => setDrill(null)} className="rounded-full p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            {drillQuery.isLoading ? <p className="text-sm text-slate-500">Loading transactions...</p> : null}
            {drillQuery.isError ? <p className="text-sm text-red-600">{drillQuery.error?.response?.data?.message || "Transactions could not be loaded."}</p> : null}
            {drillData ? (
              <>
                <p className="mb-3 text-sm text-slate-600 dark:text-gray-300">
                  {drill.metric === "receipts"
                    ? `Reconciled weight ${drillData.reconciledQuantityKg} kg`
                    : drill.metric === "profit" && drillData.reconciledAmount == null
                      ? "Cost data unavailable"
                      : `Reconciled total Rs. ${Number(drillData.reconciledAmount || 0).toLocaleString("en-US")}`}
                  {drillData.pagination ? ` · ${drillData.pagination.total} rows` : ""}
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-slate-400">
                      <tr>
                        <th className="py-2">Date</th>
                        <th className="py-2">Reference</th>
                        <th className="py-2">Party</th>
                        <th className="py-2">Amount</th>
                        {drill.metric === "receipts" ? <th className="py-2">Kg</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {(drillData.items || []).length === 0 ? (
                        <tr><td colSpan="5" className="py-4 text-slate-500">No transactions in this period.</td></tr>
                      ) : drillData.items.map((row) => (
                        <tr
                          key={row.id}
                          className={`border-t border-slate-100 dark:border-gray-800 ${row.href ? "cursor-pointer hover:bg-slate-50 dark:hover:bg-gray-800" : ""}`}
                          onClick={() => row.href && navigate(row.href)}
                        >
                          <td className="py-2">{formatWhen(row.date)}</td>
                          <td className="py-2">{row.reference}</td>
                          <td className="py-2">{row.partyName}</td>
                          <td className="py-2">{row.amount == null ? "—" : `Rs. ${Number(row.amount).toLocaleString("en-US")}`}</td>
                          {drill.metric === "receipts" ? <td className="py-2">{row.quantityKg}</td> : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {drillData.pagination && drillData.pagination.totalPages > 1 ? (
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <button
                      type="button"
                      disabled={drill.page <= 1}
                      onClick={() => setDrill((current) => ({ ...current, page: current.page - 1 }))}
                      className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span>Page {drillData.pagination.page} of {drillData.pagination.totalPages}</span>
                    <button
                      type="button"
                      disabled={drill.page >= drillData.pagination.totalPages}
                      onClick={() => setDrill((current) => ({ ...current, page: current.page + 1 }))}
                      className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                ) : null}
              </>
            ) : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}

export default Summary;
