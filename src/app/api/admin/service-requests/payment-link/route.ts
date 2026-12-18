import {
  guardAdminApi,
  adminResponseHeaders,
} from "@/lib/admin-auth";

export async function POST(req: Request) {
  const denied = guardAdminApi(req);

  if (denied) return denied;

  return Response.json(
    {
      ok: false,
      error:
        "Automatic payment link generation has been discontinued. Create payment links directly through Razorpay or Stripe.",
    },
    {
      status: 410,
      headers: adminResponseHeaders(),
    }
  );
}