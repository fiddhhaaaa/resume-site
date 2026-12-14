import { NextResponse } from "next/server";

// Automated free ATS report emails
// have been discontinued.
//
// Free reports are now requested
// through the WhatsApp workflow.

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Email report requests are no longer available. Please request your complete report through WhatsApp.",
      code: "EMAIL_REPORT_DISABLED",
    },
    {
      status: 410,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}