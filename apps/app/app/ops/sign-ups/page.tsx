import { logOps, requireOperator } from "@repo/ops/access";
import { opsStore } from "@repo/ops/server";
import type { SignUp } from "@repo/ops/store";
import {
  None,
  OpsShell,
  opsMetadata,
  roleLabel,
  STAFF,
  Table,
  Tag,
  Td,
  Th,
  when,
} from "@/components/ops/ui";
import { ApprovalAction } from "./approval-action";

// Every account, the ones waiting for approval first. Approving lets the
// user in and emails them. Operator only; never cached.
export const dynamic = "force-dynamic";
export const metadata = opsMetadata("Sign-ups");

/** The same rule as the store's approveAccount(). */
const canApprove = (signUp: SignUp): boolean =>
  signUp.emailVerified && signUp.businessName !== null && !signUp.approvedAt;

const SignUpsPage = async () => {
  const operator = await requireOperator();
  logOps(operator, "view", { page: "sign_ups" });
  const signUps = await opsStore().listSignUps();
  const waiting = signUps.filter(canApprove);

  return (
    <OpsShell
      current="/ops/sign-ups"
      label={`${waiting.length} waiting for approval`}
      title="Sign-ups"
    >
      {signUps.length === 0 ? (
        <p className="text-muted-foreground">No sign-ups yet.</p>
      ) : (
        <Table data-testid="sign-ups">
          <thead>
            <tr>
              <Th>Business</Th>
              <Th>Email</Th>
              <Th>Role</Th>
              <Th>Staff</Th>
              <Th>Signed up</Th>
              <Th>Status</Th>
              <Th>Action</Th>
            </tr>
          </thead>
          <tbody>
            {signUps.map((signUp) => (
              <Row key={signUp.userId} signUp={signUp} />
            ))}
          </tbody>
        </Table>
      )}
    </OpsShell>
  );
};

const Status = ({ signUp }: { readonly signUp: SignUp }) => {
  if (signUp.approvedAt) {
    return (
      <>
        <Tag tone="ink">Approved</Tag>
        <div className="text-muted-foreground text-xs">
          {when(signUp.approvedAt)}, {signUp.approvedBy}
        </div>
      </>
    );
  }
  if (canApprove(signUp)) {
    return <Tag tone="accent">Waiting for you</Tag>;
  }
  return (
    <Tag>
      {signUp.emailVerified ? "No business details" : "Email not confirmed"}
    </Tag>
  );
};

const Row = ({ signUp }: { readonly signUp: SignUp }) => (
  <tr data-testid="sign-up-row">
    <Td>
      <span className="font-medium">{signUp.businessName ?? <None />}</span>
      <div className="break-all text-muted-foreground text-xs">
        {signUp.website}
      </div>
    </Td>
    <Td className="break-all">{signUp.email}</Td>
    <Td>{roleLabel(signUp.role, signUp.roleOther)}</Td>
    <Td className="whitespace-nowrap">
      {signUp.staffCount ? STAFF[signUp.staffCount] : <None />}
    </Td>
    <Td className="whitespace-nowrap">{when(signUp.createdAt)}</Td>
    <Td>
      <Status signUp={signUp} />
    </Td>
    <Td>
      {signUp.approvedAt || canApprove(signUp) ? (
        <ApprovalAction
          approved={signUp.approvedAt !== null}
          userId={signUp.userId}
        />
      ) : (
        <None />
      )}
    </Td>
  </tr>
);

export default SignUpsPage;
