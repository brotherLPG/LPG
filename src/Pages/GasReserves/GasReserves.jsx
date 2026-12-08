import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CirclePlus, Pencil } from "lucide-react";
import { useGasReserves } from "../../queries/gasReserves/gasReserves.queries";
import { usePermissions } from "../../contexts/PermissionContext";

const formatDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
};

const formatRs = (value) => Number(value || 0).toLocaleString(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function GasReserves() {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [search, setSearch] = useState("");
  const { data, isLoading } = useGasReserves({ search, page: 1, limit: 100 });
  const reserves = data?.data?.items || [];
  const totalKg = useMemo(
    () => reserves.reduce((sum, reserve) => sum + (Number(reserve.reserveQuantityKg) || 0), 0),
    [reserves]
  );

  return (
    <main className="min-h-full bg-[#F8FAFC] p-4 dark:bg-gray-950 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs">
            <button type="button" onClick={() => navigate("/dashboard")} className="font-medium text-slate-400 hover:text-slate-600 dark:text-gray-500">Dashboard</button>
            <span className="px-1 text-slate-400">/</span>
            <span className="font-semibold text-slate-600 dark:text-gray-300">Reserve Gas</span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">Reserve Gas</h1>
          <p className="text-sm text-slate-500 dark:text-gray-400">
            Extra gas taken from the tank. This is separate from a filling batch and separate from a gas leak.
          </p>
        </div>
        {can("filling-batches", "create") ? (
          <button
            type="button"
            onClick={() => navigate("/gas-reserves/record")}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-amber-700"
          >
            <CirclePlus className="h-4 w-4" /> Record reserve gas
          </button>
        ) : null}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search reserve number or note"
          className="w-full max-w-sm rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-amber-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
        />
        <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
          Shown reserve: {totalKg.toLocaleString()} KG
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 dark:bg-gray-800 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Reserve #</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Reserve KG</th>
              <th className="px-4 py-3">Price / kg</th>
              <th className="px-4 py-3">Value</th>
              <th className="px-4 py-3">Note</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan="7" className="px-4 py-8 text-center text-slate-500">Loading reserve gas...</td></tr>
            ) : reserves.length === 0 ? (
              <tr><td colSpan="7" className="px-4 py-8 text-center text-slate-500">No reserve gas has been recorded yet.</td></tr>
            ) : reserves.map((reserve) => (
              <tr key={reserve._id} className="border-t border-slate-100 dark:border-gray-800">
                <td className="px-4 py-3 font-bold text-slate-800 dark:text-gray-100">{reserve.reserveNumber}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-gray-300">{formatDate(reserve.reservedAt)}</td>
                <td className="px-4 py-3 font-semibold text-amber-800 dark:text-amber-300">{Number(reserve.reserveQuantityKg || 0).toLocaleString()} KG</td>
                <td className="px-4 py-3 text-slate-600 dark:text-gray-300">Rs {formatRs(reserve.costPerKg)}</td>
                <td className="px-4 py-3 font-semibold text-amber-800 dark:text-amber-300">Rs {formatRs(reserve.valueAmount)}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-gray-300">{reserve.remarks || "—"}</td>
                <td className="px-4 py-3 text-right">
                  {can("filling-batches", "update") ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/gas-reserves/edit/${reserve._id}`)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 dark:text-gray-300"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

export default GasReserves;
