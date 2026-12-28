import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import { OpsShell, opsMetadata, when } from "@/components/ops/ui";
import { InviteCodes } from "./invite-codes";
import { PipelineTable, type SerializedPipelineRow } from "./pipeline-table";

// Unified Stage 1 pipeline: waitlist requests, invites, interviews, scoping
// and choices in one table. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Pipeline");

const OpsPipelinePage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "pipeline" });
  const store = opsStore();
  const [rows, codes] = await Promise.all([
    store.listPipeline(),
    store.listCodes(),
  ]);
  const serialized: SerializedPipelineRow[] = rows.map((row) => ({
    key: row.key,
    email: row.email,
    name: row.name,
    businessName: row.businessName,
    website: row.website,
    status: row.status,
    updatedAtIso: row.updatedAt.toISOString(),
    updatedLabel: when(row.updatedAt),
    href: row.href,
  }));

  return (
    <OpsShell
      current="/ops"
      label={`${rows.length} ${rows.length === 1 ? "person" : "people"}`}
      title="Pipeline"
    >
      <InviteCodes
        codes={codes.map(({ createdAt, ...code }) => ({
          ...code,
          created: when(createdAt),
        }))}
      />
      <PipelineTable rows={serialized} />
    </OpsShell>
  );
};

export default OpsPipelinePage;
