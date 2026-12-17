import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Specimen } from "./specimen";

// A development tool, never shipped: production builds answer 404.
// Its strings are English-only on purpose, since no user reads them.

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Design specimen",
  robots: { index: false, follow: false },
};

const DesignSpecimenPage = () => {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <Specimen />;
};

export default DesignSpecimenPage;
