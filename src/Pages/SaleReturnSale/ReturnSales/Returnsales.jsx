import  { useState } from "react";
import { Search } from "lucide-react";
// import { useNavigate } from "react-router-dom";
import GlobalTable from "../../../utils/GlobalTable";
import { useReturnSales } from "../../../queries/returnsales/returnsales.queries";
// import { usePermissions } from "../../../contexts/PermissionContext";

function Returnsales() {
  // const navigate = useNavigate();
  // const { can } = usePermissions();
  const [searchTerm, setSearchTerm] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);

  const params = {
    page,
    limit: 10,
    ...(searchTerm && { search: searchTerm }),
    ...(startDate && { startDate }),
    ...(endDate && { endDate }),
  };

  const { data: returnSalesData, isLoading } = useReturnSales(params);

  const returnSales = (returnSalesData?.data?.items || []).map((item) => ({
    ...item,
    id: item.id || item._id,
  }));
  const pagination = returnSalesData?.data?.pagination || { total: 0, totalPages: 0, page: 1, limit: 20 };

  const returnSalesColumns = [
    {
      key: "returnNumber",
      label: "Return Number",
      isRowHeader: true,
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName: "px-4 py-4 whitespace-nowrap text-nowrap",
      renderCell: (item) => (
        <span className="font-bold text-slate-800 dark:text-gray-100 text-[13px]">
          {item.returnNumber}
        </span>
      ),
    },
    {
      key: "originalInvoiceNumber",
      label: "Original Invoice",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName:
        "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium whitespace-nowrap text-nowrap",
    },
    {
      key: "customerName",
      label: "Customer",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName:
        "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium whitespace-nowrap text-nowrap",
    },
    {
      key: "totalReturnAmount",
      label: "Return Amount",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName: "px-4 py-4 whitespace-nowrap text-nowrap",
      renderCell: (item) => (
        <span className="text-orange-600 dark:text-orange-400 font-bold text-[13px]">
          PKR {item.totalReturnAmount?.toLocaleString() || 0}
        </span>
      ),
    },
    {
      key: "itemCount",
      label: "Items Returned",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName:
        "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium whitespace-nowrap text-nowrap",
    },
    {
      key: "returnReasonLabel",
      label: "Reason",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName:
        "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium whitespace-nowrap text-nowrap",
    },
    {
      key: "returnDate",
      label: "Return Date",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName:
        "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium whitespace-nowrap text-nowrap",
      renderCell: (item) => {
        const date = new Date(item.returnDate);
        return date.toLocaleDateString();
      },
    },
    {
      key: "adjustmentTypeLabel",
      label: "Adjustment Type",
      className:
        "bg-slate-50/80 dark:bg-gray-800/80 px-4 py-4 text-[13px] font-bold text-slate-700 dark:text-gray-300 whitespace-nowrap text-nowrap",
      cellClassName:
        "px-4 py-4 text-slate-600 dark:text-gray-400 text-[13px] font-medium whitespace-nowrap text-nowrap",
    },
  
  ];

  return (
    <>
      {/* Filters */}
      <div className="mb-6 rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-center">
          <label className="relative col-span-1 sm:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-gray-500 h-4 w-4" />
            <input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-slate-50/50 dark:bg-gray-800/50 py-2.5 pl-10 pr-3 text-sm text-slate-700 dark:text-gray-300 outline-none transition placeholder:text-slate-500 dark:placeholder:text-gray-400 focus:border-[#008951] focus:ring-1 focus:ring-[#008951]"
              placeholder="Search by customer or return number..."
            />
          </label>
          <div>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none focus:border-[#008951] sm:w-48 lg:w-56"
            />
          </div>
          <div>
            <input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="w-full rounded-md border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm font-medium text-slate-600 dark:text-gray-400 outline-none focus:border-[#008951] sm:w-48 lg:w-56"
            />
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 dark:border-gray-700 bg-white dark:bg-gray-900 shadow-sm">
        <GlobalTable
          columns={returnSalesColumns}
          data={returnSales}
          ariaLabel="Return Sales Table"
          className=""
          rowClassName="border-b border-slate-100 dark:border-gray-800 last:border-0 hover:bg-slate-50 dark:hover:bg-gray-800 transition-colors whitespace-nowrap text-nowrap"
          emptyContent={
            isLoading ? "Loading return sales..." : "No return sales match your search."
          }
          pagination={true}
          rowsPerPage={pagination.limit || 10}
          totalCount={pagination.total}
          page={page}
          onPageChange={setPage}
        />
      </div>
    </>
  );
}

export default Returnsales;