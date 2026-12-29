import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ExportCsvButton } from "@/components/prolx-os/export-csv-button";
import {
  EmptyState,
  ErrorState,
  formatStatusLabel,
} from "@/components/prolx-os/ui-primitives";

export type Option = { value: string; label: string };

export function Field({
  label,
  name,
  type = "text",
  required = false,
  value,
  step,
  minLength,
  placeholder,
}: {
  label: string;
  name: string;
  type?: string;
  required?: boolean;
  value?: string;
  step?: string;
  minLength?: number;
  placeholder?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
      <span>
        {label}
        {required && (
          <span className="ml-0.5 text-red-500" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <Input
        name={name}
        type={type}
        required={required}
        defaultValue={value}
        step={step}
        minLength={minLength}
        placeholder={placeholder}
        className="h-10 bg-background"
      />
    </label>
  );
}

export function Choice({
  label,
  name,
  options,
  optional,
  value,
}: {
  label: string;
  name: string;
  options: Option[];
  optional?: string;
  value?: string;
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-sm font-medium text-foreground">
      <span>
        {label}
        {!optional && (
          <span className="ml-0.5 text-red-500" aria-hidden="true">
            *
          </span>
        )}
      </span>
      <select
        name={name}
        required={!optional}
        defaultValue={value || ""}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <option value="" disabled={!optional}>
          {optional || "Select an option"}
        </option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="mb-5 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Records({
  title,
  headers,
  rows,
  path,
  page,
  hasMore,
  query,
  error,
  exportFilename,
  emptyTitle,
  emptyDescription,
}: {
  title: string;
  headers: string[];
  rows: { id: string; cells: ReactNode[] }[];
  path: string;
  page: number;
  hasMore: boolean;
  query?: string;
  error?: boolean;
  exportFilename?: string;
  emptyTitle?: string;
  emptyDescription?: string;
}) {
  const pageHref = (target: number) => {
    const params = new URLSearchParams(parameters);
    if (query) params.set("q", query);
    params.set("page", String(target));
    return action + "?" + params;
  };
  const [action, parameters] = path.split("?");
  const csvRows = exportFilename
    ? rows.map((row) =>
        row.cells.map((cell) =>
          typeof cell === "string" ||
          typeof cell === "number" ||
          typeof cell === "boolean"
            ? cell
            : "",
        ),
      )
    : [];

  return (
    <Panel
      title={title}
      actions={
        exportFilename && !error && rows.length > 0 ? (
          <ExportCsvButton
            filename={exportFilename}
            headers={headers}
            rows={csvRows}
          />
        ) : undefined
      }
    >
      {query !== undefined && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <form
            action={action}
            className="flex w-full flex-wrap gap-2 sm:w-auto"
          >
            {Array.from(new URLSearchParams(parameters)).map(
              ([name, value]) => (
                <input type="hidden" key={name} name={name} value={value} />
              ),
            )}
            <Input
              className="min-h-11 w-full sm:w-64"
              name="q"
              aria-label="Search records"
              placeholder="Search records..."
              maxLength={100}
              defaultValue={query}
            />
            <Button
              type="submit"
              variant="outline"
              size="sm"
              className="min-h-11"
            >
              <Search size={14} className="mr-1.5" aria-hidden="true" />
              Search
            </Button>
            {query && (
              <Link
                href={path}
                className="self-center px-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
              >
                Clear
              </Link>
            )}
          </form>
        </div>
      )}

      {error ? (
        <ErrorState
          title={`Could not load ${title.toLowerCase()}`}
          retryHref={pageHref(page)}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            emptyTitle ?? (query ? "No matching records" : "No records yet")
          }
          description={
            emptyDescription ??
            (query
              ? "Try adjusting your search filter."
              : `No ${title.toLowerCase()} found for this scope.`)
          }
        />
      ) : (
        <>
          <div
            className="mobileRecords sm:hidden"
            role="region"
            aria-label={title}
          >
            {rows.map(({ id, cells }) => (
              <details key={id}>
                <summary>
                  {cells[0]}{" "}
                  {cells.map((cell, i) =>
                    i > 0 && /status|state/i.test(headers[i]) ? (
                      <span
                        key={i}
                        className="block pt-1 text-sm font-normal text-muted-foreground"
                      >
                        {headers[i]} · {cell}
                      </span>
                    ) : null,
                  )}
                </summary>
                <dl>
                  {cells.map((cell, i) =>
                    i > 0 && !/status|state/i.test(headers[i]) ? (
                      <div key={i}>
                        <dt>{headers[i]}</dt>
                        <dd>{cell ?? "—"}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>
              </details>
            ))}
          </div>
          <div
            className="hidden sm:block overflow-x-auto rounded-lg border"
            role="region"
            aria-label={title}
            tabIndex={0}
          >
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  {headers.map((header) => (
                    <th
                      key={header}
                      scope="col"
                      className="whitespace-nowrap px-3.5 py-2.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map(({ id, cells }) => (
                  <tr key={id} className="transition-colors hover:bg-muted/25">
                    {cells.map((cell, index) => (
                      <td
                        key={headers[index] ?? index}
                        className="max-w-[22rem] break-words px-3.5 py-3 align-middle text-foreground"
                      >
                        {cell ?? (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(page > 1 || hasMore) && (
            <nav
              className="mt-4 flex items-center justify-between text-xs text-muted-foreground"
              aria-label={`${title} pagination`}
            >
              <span>Page {page}</span>
              <div className="flex items-center gap-2">
                {page > 1 && (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                  >
                    <Link href={pageHref(page - 1)}>
                      <ChevronLeft
                        size={14}
                        className="mr-1"
                        aria-hidden="true"
                      />
                      Previous
                    </Link>
                  </Button>
                )}
                {hasMore && (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                  >
                    <Link href={pageHref(page + 1)}>
                      Next
                      <ChevronRight
                        size={14}
                        className="ml-1"
                        aria-hidden="true"
                      />
                    </Link>
                  </Button>
                )}
              </div>
            </nav>
          )}
        </>
      )}
    </Panel>
  );
}

export function labelStatus(value: string) {
  return formatStatusLabel(value);
}
