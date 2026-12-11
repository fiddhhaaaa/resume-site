import { site } from "@/config/site";
import { RETENTION } from "@/config/retention";
import { esc } from "./html";

function wrap(body: string) {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;font-size:14px;line-height:1.6">
      <p style="margin:0;color:#6b7280">${esc(site.name)}</p>
      ${body}
      <hr style="border:none;border-top:1px solid #e5e7eb;margin:24px 0" />
      <p style="font-size:12px;color:#9ca3af;margin:0">
        Questions? ${esc(site.supportEmail)}
      </p>
    </div>
  </body>
</html>`;
}

const button = (
  href: string,
  label: string
) =>
  `<p style="margin:24px 0;text-align:center">
    <a href="${esc(href)}"
       style="background:#4f46e5;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:bold;display:inline-block">
       ${esc(label)}
    </a>
  </p>`;

// To the customer, right after payment

export function buildOrderConfirmationEmail({
  name,
  amountText,
  orderUrl,
}: {
  name: string;
  amountText: string;
  orderUrl: string;
}) {
  const first =
    name.trim().split(/\s+/)[0] || "there";

  const subject =
    "Payment received: send us your resume details";

  const text = [
    `Hi ${first},`,
    "",
    `Thank you. We received your payment of ${amountText}.`,
    "Next step: upload your current resume and tell us the job you want.",
    "",
    `Your order page: ${orderUrl}`,
    "",
    "Keep this link. You can use it to see your order status and, later, to download your finished resume.",
  ].join("\n");

  const html = wrap(`
    <h1 style="margin:8px 0 16px;font-size:22px">
      Thank you, ${esc(first)}
    </h1>

    <p>
      We received your payment of
      <strong>${esc(amountText)}</strong>.
    </p>

    <p>
      Next step: upload your current resume
      and tell us the job you want.
    </p>

    ${button(
      orderUrl,
      "Send my resume details"
    )}

    <p style="color:#6b7280">
      Keep this email. The same link shows
      your order status and, later,
      your finished resume.
    </p>
  `);

  return {
    subject,
    html,
    text,
  };
}

// To your team, when the customer
// has sent their details

export function buildTeamEmail({
  name,
  email,
  jobTitle,
  market,
  level,
  adminUrl,
}: {
  name: string;
  email: string;
  jobTitle: string;
  market: string;
  level: string;
  adminUrl: string;
}) {
  const subject =
    `New resume order: ${jobTitle} (${market})`;

  const text = [
    "A customer has sent their details.",
    "",
    `Name: ${name}`,
    `Email: ${email}`,
    `Target job: ${jobTitle}`,
    `Market: ${market}`,
    `Level: ${level}`,
    "",
    `Open the order: ${adminUrl}`,
  ].join("\n");

  const html = wrap(`
    <h1 style="margin:8px 0 16px;font-size:20px">
      New resume order
    </h1>

    <p>
      <strong>${esc(name)}</strong>
      (${esc(email)})<br/>

      Target job: ${esc(jobTitle)}<br/>

      Market: ${esc(market)} ·
      Level: ${esc(level)}
    </p>

    ${button(
      adminUrl,
      "Open the order"
    )}
  `);

  return {
    subject,
    html,
    text,
  };
}

// To the customer, when their
// completed resume is delivered

export function buildDeliveryEmail({
  name,
  orderUrl,
  fileName,
}: {
  name: string;
  orderUrl: string;
  fileName: string;
}) {
  const first =
    name.trim().split(/\s+/)[0] || "there";

  const retentionDays =
    RETENTION.filesAfterDeliveryDays;

  const subject =
    "Your professionally rewritten resume is ready!";

  const text = [
    `Hi ${first},`,
    "",
    "Good news! Your professionally rewritten resume is ready.",
    "",
    `File: ${fileName}`,
    "",
    "Open your order page to download your completed resume:",
    "",
    orderUrl,
    "",
    `Your resume is available for download for up to ${retentionDays} days after delivery.`,
    "",
    "Please download and save a copy for your records.",
    "",
    "Your order link is private. Do not share it with anyone you do not authorize to access your resume.",
    "",
    `If you have any questions, contact us at ${site.supportEmail}.`,
    "",
    `Thank you for choosing ${site.name}.`,
  ].join("\n");

  const html = wrap(`
    <h1 style="margin:8px 0 16px;font-size:24px">
      Your resume is ready!
    </h1>

    <p>
      Hi ${esc(first)},
    </p>

    <p>
      Good news! Your professionally rewritten
      resume is ready to download.
    </p>

    <div style="margin:20px 0;padding:16px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px">

      <p style="margin:0;color:#6b7280;font-size:12px">
        COMPLETED RESUME
      </p>

      <p style="margin:6px 0 0;font-weight:bold;word-break:break-word">
        ${esc(fileName)}
      </p>

      <p style="margin:8px 0 0;color:#15803d;font-size:13px">
        Ready for download
      </p>

    </div>

    ${button(
      orderUrl,
      "Download my resume"
    )}

    <div style="margin:20px 0;padding:16px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px">

      <p style="margin:0;font-weight:bold;color:#92400e">
        Download availability
      </p>

      <p style="margin:6px 0 0;color:#92400e;font-size:13px">
        Your resume is available for download
        for up to ${retentionDays} days after
        delivery. Please download and save
        a copy for your records.
      </p>

    </div>

    <p style="font-size:13px;color:#6b7280">
      Your order link is private.
      Do not share it with anyone you do not
      authorize to access your resume.
    </p>

    <p>
      Thank you for choosing
      ${esc(site.name)}.
    </p>
  `);

  return {
    subject,
    html,
    text,
  };
}