import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CirclePlus, Pencil } from "lucide-react";
import { useGasLeaks } from "../../queries/gasLeaks/gasLeaks.queries";
import { usePermissions } from "../../contexts/PermissionContext";

const formatDate = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
};

function GasLeaks() {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const [search, setSearch] = useState("");
  const { data, isLoading } = useGasLeaks({ search, page: 1, limit: 100 });
  const leaks = data?.data?.items || [];
  const totalKg = useMemo(
    () => leaks.reduce((sum, leak) => sum + (Number(leak.leakQuantityKg) || 0), 0),
    [leaks]
  );

  return (
    <main className="min-h-full bg-[#F8FAFC] p-4 dark:bg-gray-950 sm:p-6 lg:p-8">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs">
            <button type="button" onClick={() => navigate("/dashboard")} className="font-medium text-slate-400 hover:text-slate-600 dark:text-gray-500">Dashboard</button>
            <span className="px-1 text-slate-400">/</span>
            <span className="font-semibold text-slate-600 dark:text-gray-300">Gas Leaks</span>
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-gray-100">Gas Leaks</h1>
          <p className="text-sm text-slate-500 dark:text-gray-400">
            Gas already in the tank that leaked later. Enter it on the day you are informed. The date can be two or three days ago.
          </p>
        </div>
        {can("lpg-receipts", "create") ? (
          <button
            type="button"
            onClick={() => navigate("/gas-leaks/record")}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-rose-700"
          >
            <CirclePlus className="h-4 w-4" /> Record gas leak
          </button>
        ) : null}
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search leak number or note"
          className="w-full max-w-sm rounded-md border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
        />
        <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
          Shown leaks: {totalKg.toLocaleString()} KG
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-gray-700 dark:bg-gray-900">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wide text-slate-500 dark:bg-gray-800 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Leak #</th>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Leaked KG</th>
              <th className="px-4 py-3">Price / kg</th>
              <th className="px-4 py-3">Loss</th>
              <th className="px-4 py-3">Note</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan="7" className="px-4 py-8 text-center text-slate-500">Loading gas leaks...</td></tr>
            ) : leaks.length === 0 ? (
              <tr><td colSpan="7" className="px-4 py-8 text-center text-slate-500">No gas leak has been recorded yet.</td></tr>
            ) : leaks.map((leak) => (
              <tr key={leak._id} className="border-t border-slate-100 dark:border-gray-800">
                <td className="px-4 py-3 font-bold text-slate-800 dark:text-gray-100">{leak.leakNumber}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-gray-300">{formatDate(leak.leakedAt)}</td>
                <td className="px-4 py-3 font-semibold text-rose-700 dark:text-rose-300">{Number(leak.leakQuantityKg || 0).toLocaleString()} KG</td>
                <td className="px-4 py-3 text-slate-600 dark:text-gray-300">Rs {Number(leak.costPerKg || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td className="px-4 py-3 font-semibold text-rose-700 dark:text-rose-300">Rs {Number(leak.lossAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td className="px-4 py-3 text-slate-600 dark:text-gray-300">{leak.remarks || "—"}</td>
                <td className="px-4 py-3 text-right">
                  {can("lpg-receipts", "update") ? (
                    <button
                      type="button"
                      onClick={() => navigate(`/gas-leaks/edit/${leak._id}`)}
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

export default GasLeaks;
