import { redirect } from "next/navigation";

// Backwards-compatible redirect from /options to /proposals.
export const dynamic = "force-dynamic";

const OptionsRedirectPage = () => {
  redirect("/proposals");
};

export default OptionsRedirectPage;
