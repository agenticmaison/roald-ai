import { assertNoDevOnlyEnvInProduction } from "@repo/model/dev-only";

// Runs once when the server starts. Settings that exist only for local
// development (a fake model server, the website fetch allowlist) stop a
// production server here instead of quietly changing where it connects.
export function register() {
  assertNoDevOnlyEnvInProduction();
}
