
import fs from "node:fs";

const file = "src/components/PaymentRecovery.tsx";

let source = fs.readFileSync(file, "utf8")
  .replace(/\r\n/g, "\n");

function replaceOnce(before, after, label) {
  if (source.split(before).length !== 2) {
    throw new Error(`Unexpected source: ${label}`);
  }

  source = source.replace(before, () => after);

  console.log(`PASS: ${label}`);
}

// 1. Display the server response without refreshing.

replaceOnce(
  `        setMessage(
          "Your payment has not been confirmed yet. If money was deducted, please do not pay again."
        );

        router.refresh();

        return;`,
  `        setMessage(
          safeMessage(
            result.message,
            "Your payment has not been confirmed yet. If money was deducted, please do not pay again."
          )
        );

        return;`,
  "Preserve pending payment feedback"
);

// 2. Preserve feedback when retry is pending.

replaceOnce(
  `        release();

        router.refresh();

        return;`,
  `        release();

        return;`,
  "Preserve pending retry feedback"
);

// 3. Preserve feedback when checkout is dismissed.

replaceOnce(
  `          release();

          router.refresh();
        },`,
  `          release();
        },`,
  "Preserve checkout dismissal feedback"
);

// 4. Move messages directly below the check button.

const startMarker =
  "        {/* Payment status messages */}";

const endMarker =
  "        {/* Customer reassurance */}";

const start = source.indexOf(startMarker);
const end = source.indexOf(endMarker);

if (
  start === -1 ||
  end === -1 ||
  end <= start ||
  source.split(startMarker).length !== 2 ||
  source.split(endMarker).length !== 2
) {
  throw new Error("Unable to locate feedback section");
}

const feedback = source.slice(start, end);

source =
  source.slice(0, start) +
  source.slice(end);

replaceOnce(
  "        {/* Payment retry availability */}",
  feedback +
    "        {/* Payment retry availability */}",
  "Move feedback below payment status button"
);

// 5. Write only after all checks succeed.

fs.writeFileSync(file, source, "utf8");

console.log("------------------------");
console.log("Payment recovery feedback updated.");
console.log("All 4 changes applied successfully.");
