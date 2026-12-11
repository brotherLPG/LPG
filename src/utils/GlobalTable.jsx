import { useEffect, useState } from "react";
import { Pagination, Table } from "@heroui/react";

const GlobalTable = ({
  columns = [],
  data = [],
  pagination = false,
  highlightFirstRow = false,
  rowsPerPage = 5,
  ariaLabel = "Table",
  className = "",
  rowClassName = "border-b border-slate-100 dark:border-gray-800 last:border-b-0 hover:bg-slate-50 dark:hover:bg-gray-800",
  emptyContent = "No data available",
  // Server-side pagination props (optional)
  totalCount = undefined,
  totalPages: totalPagesProp = undefined,
  page: pageProp = undefined,
  onPageChange = undefined,
}) => {
  const [internalPage, setInternalPage] = useState(1);

  // Determine whether we're in server-side mode by presence of totalCount or controlled page/onPageChange
  const isServerSide =
    typeof totalCount === "number" ||
    typeof pageProp === "number" ||
    typeof onPageChange === "function";

  const effectiveTotal =
    typeof totalCount === "number" ? totalCount : data.length;

  const totalPages = typeof totalPagesProp === "number" && totalPagesProp > 0
    ? totalPagesProp
    : Math.max(1, Math.ceil(effectiveTotal / rowsPerPage));

  // effectivePage: prefer controlled prop, otherwise internal state
  const effectivePage = typeof pageProp === "number" ? pageProp : internalPage;

  useEffect(() => {
    // reset to first page when data length or rowsPerPage changes (client-side mode)
    if (!isServerSide) setInternalPage(1);
  }, [data.length, rowsPerPage, isServerSide]);

  useEffect(() => {
    // A zero total means the next page is still loading, not that the page is invalid.
    if (effectiveTotal === 0) return;
    if (effectivePage > totalPages) {
      // if controlled, invoke callback; otherwise update internal
      if (onPageChange) onPageChange(totalPages);
      else setInternalPage(totalPages);
    }
  }, [effectivePage, totalPages, onPageChange, effectiveTotal]);

  const startIndex = (effectivePage - 1) * rowsPerPage;

  // For server-side mode the `data` is assumed to already be the paged slice
  const paginatedData = pagination
    ? isServerSide
      ? data
      : data.slice(startIndex, startIndex + rowsPerPage)
    : data;

  const start = effectiveTotal === 0 ? 0 : startIndex + 1;

  const end =
    effectiveTotal === 0
      ? 0
      : Math.min(
          startIndex + (isServerSide ? Math.max(data.length, 0) : rowsPerPage),
          effectiveTotal,
        );

  const getVisiblePages = () => {
    if (totalPages <= 5)
      return Array.from({ length: totalPages }, (_, index) => index + 1);

    const pages = [];

    if (effectivePage <= 3) {
      return [1, 2, 3, 4, "ellipsis-end", totalPages];
    }

    if (effectivePage >= totalPages - 2) {
      return [
        1,
        "ellipsis-start",
        totalPages - 3,
        totalPages - 2,
        totalPages - 1,
        totalPages,
      ];
    }

    return [
      1,
      "ellipsis-start",
      effectivePage - 1,
      effectivePage,
      effectivePage + 1,
      "ellipsis-end",
      totalPages,
    ];
  };

  const visiblePages = getVisiblePages();

  return (
    <Table
      aria-label={ariaLabel}
      className={`min-w-0 w-full overflow-auto bg-white px-3 pb-3 pt-2 dark:bg-gray-900 ${className} h-88 max-h-88`}
    >
      <Table.ScrollContainer className="overflow-x-auto">
        <Table.Content className="min-w-300">
          {/* Header */}
          <Table.Header className="bg-white dark:bg-gray-900">
            {columns.map((column) => (
              <Table.Column
                key={column.key}
                isRowHeader={column.isRowHeader || false}
                className={`
                  px-2
                  py-1.5
                  ${/\btext-(left|center|right|start|end)\b/.test(column.className || "") ? "" : "text-left"}
                  font-bold
                  text-tertiary
                  ${column.className || ""}
                `}
              >
                {column.label}
              </Table.Column>
            ))}
          </Table.Header>

          {/* Body */}
          <Table.Body
            items={paginatedData}
            renderEmptyState={() => (
              <div className="flex min-h-50 w-full items-center justify-center text-center text-sm text-slate-500 dark:text-gray-400">
                {emptyContent}
              </div>
            )}
          >
            {(item) => {
              const rowIndex = paginatedData.indexOf(item);
              const resolvedRowClassName =
                typeof rowClassName === "function"
                  ? rowClassName(item, rowIndex)
                  : rowClassName;
              return (
                <Table.Row
                  key={item.id || item.key}
                  // className={resolvedRowClassName}
                  className={
                    String(resolvedRowClassName || "").includes("sales-offline-row")
                      ? resolvedRowClassName
                      : highlightFirstRow && rowIndex === 0
                        ? "sales-highlight-row"
                        : resolvedRowClassName
                  }
                >
                  {columns.map((column) => (
                    <Table.Cell
                      key={column.key}
                      className={`px-2 py-2 ${column.cellClassName || ""}`}
                    >
                      {column.renderCell ? (
                        column.renderCell(item)
                      ) : (
                        <span className="text-[12px] text-tertiary">
                          {item[column.key]}
                        </span>
                      )}
                    </Table.Cell>
                  ))}
                </Table.Row>
              );
            }}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>

      {/* Pagination OUTSIDE Table.Content */}
      {pagination && data.length > 0 && (
        <Table.Footer>
          <Pagination size="sm" className="max-w-full overflow-x-auto">
            <Pagination.Summary>
              {start} to {end} of {effectiveTotal} results
            </Pagination.Summary>

            <Pagination.Content>
              <Pagination.Item>
                <Pagination.Previous
                  isDisabled={effectivePage === 1}
                  onPress={() => {
                    const next = Math.max(1, effectivePage - 1);
                    if (onPageChange) onPageChange(next);
                    else setInternalPage(next);
                  }}
                >
                  <Pagination.PreviousIcon />
                  Prev
                </Pagination.Previous>
              </Pagination.Item>

              {visiblePages.map((page, index) => {
                if (page === "ellipsis-start" || page === "ellipsis-end") {
                  return (
                    <Pagination.Item key={`${page}-${index}`}>
                      <span className="px-2 text-sm text-slate-400 dark:text-gray-500">...</span>
                    </Pagination.Item>
                  );
                }

                return (
                  <Pagination.Item key={page}>
                    <Pagination.Link
                      isActive={page === effectivePage}
                      onPress={() => {
                        if (onPageChange) onPageChange(page);
                        else setInternalPage(page);
                      }}
                      className={
                        page === effectivePage ? "bg-[#0f4bb8] text-white" : ""
                      }
                    >
                      {page}
                    </Pagination.Link>
                  </Pagination.Item>
                );
              })}

              <Pagination.Item>
                <Pagination.Next
                  isDisabled={effectivePage === totalPages}
                  onPress={() => {
                    const next = Math.min(totalPages, effectivePage + 1);
                    if (onPageChange) onPageChange(next);
                    else setInternalPage(next);
                  }}
                >
                  Next
                  <Pagination.NextIcon />
                </Pagination.Next>
              </Pagination.Item>
            </Pagination.Content>
          </Pagination>
        </Table.Footer>
      )}
    </Table>
  );
};

export default GlobalTable;
