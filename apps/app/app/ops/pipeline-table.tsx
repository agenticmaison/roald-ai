"use client";

import { Button } from "@repo/design-system/components/ui/button";
import {
  PIPELINE_STATUS_LABEL,
  PIPELINE_STATUS_ORDER,
  PIPELINE_STATUSES,
  type PipelineStatus,
} from "@repo/ops/stats";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { None, PipelineStatusTag, Table, Td, Th } from "@/components/ops/ui";

export interface SerializedPipelineRow {
  readonly businessName: string | null;
  readonly email: string;
  readonly href: string;
  readonly key: string;
  readonly name: string | null;
  readonly status: PipelineStatus;
  readonly updatedAtIso: string;
  readonly updatedLabel: string;
  readonly website: string | null;
}

type SortBy = "updated_desc" | "status_asc" | "status_desc";

export const PipelineTable = ({
  rows,
}: {
  readonly rows: readonly SerializedPipelineRow[];
}) => {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<PipelineStatus | "all">(
    "all"
  );
  const [sortBy, setSortBy] = useState<SortBy>("updated_desc");

  const counts = useMemo(() => {
    const map = new Map<PipelineStatus, number>();
    for (const row of rows) {
      map.set(row.status, (map.get(row.status) ?? 0) + 1);
    }
    return map;
  }, [rows]);

  const visible = useMemo(() => {
    const filtered =
      statusFilter === "all"
        ? rows
        : rows.filter((row) => row.status === statusFilter);
    return [...filtered].sort((a, b) => {
      if (sortBy === "status_asc") {
        const diff =
          PIPELINE_STATUS_ORDER[a.status] - PIPELINE_STATUS_ORDER[b.status];
        return diff !== 0 ? diff : b.updatedAtIso.localeCompare(a.updatedAtIso);
      }
      if (sortBy === "status_desc") {
        const diff =
          PIPELINE_STATUS_ORDER[b.status] - PIPELINE_STATUS_ORDER[a.status];
        return diff !== 0 ? diff : b.updatedAtIso.localeCompare(a.updatedAtIso);
      }
      return b.updatedAtIso.localeCompare(a.updatedAtIso);
    });
  }, [rows, statusFilter, sortBy]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex flex-col gap-1">
            <span className="label-caps text-muted-foreground">Status</span>
            <select
              aria-label="Filter by status"
              className="h-11 border border-input bg-background px-3 text-sm"
              onChange={(event) =>
                setStatusFilter(event.target.value as PipelineStatus | "all")
              }
              value={statusFilter}
            >
              <option value="all">All ({rows.length})</option>
              {PIPELINE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {PIPELINE_STATUS_LABEL[status]} ({counts.get(status) ?? 0})
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="label-caps text-muted-foreground">Sort by</span>
            <select
              aria-label="Sort pipeline"
              className="h-11 border border-input bg-background px-3 text-sm"
              onChange={(event) => setSortBy(event.target.value as SortBy)}
              value={sortBy}
            >
              <option value="updated_desc">Last updated (newest)</option>
              <option value="status_asc">Status (earliest first)</option>
              <option value="status_desc">Status (furthest first)</option>
            </select>
          </label>
        </div>
        <Button asChild>
          <Link href="/ops/invites/new">Invite someone</Link>
        </Button>
      </div>

      {visible.length === 0 ? (
        <p className="text-muted-foreground">No matching people.</p>
      ) : (
        <Table data-testid="pipeline">
          <thead>
            <tr>
              <Th>Email</Th>
              <Th>Name</Th>
              <Th>Website</Th>
              <Th>Status</Th>
              <Th>Last updated</Th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr
                className="cursor-pointer transition-colors hover:bg-muted/60"
                data-status={row.status}
                data-testid="pipeline-row"
                key={row.key}
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a")) {
                    return;
                  }
                  router.push(row.href);
                }}
              >
                <Td className="break-all">
                  <Link
                    className="font-medium underline underline-offset-4"
                    href={row.href}
                  >
                    {row.email}
                  </Link>
                </Td>
                <Td>
                  {row.name ?? row.businessName ?? <None />}
                  {row.name &&
                  row.businessName &&
                  row.name !== row.businessName ? (
                    <div className="text-muted-foreground text-xs">
                      {row.businessName}
                    </div>
                  ) : null}
                </Td>
                <Td className="break-all">{row.website ?? <None />}</Td>
                <Td className="whitespace-nowrap">
                  <PipelineStatusTag status={row.status} />
                </Td>
                <Td className="whitespace-nowrap tabular-nums">
                  {row.updatedLabel}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
};
