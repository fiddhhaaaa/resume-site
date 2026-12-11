"use client";

import {
  useState,
  useRef,
} from "react";

import { useRouter } from "next/navigation";

const MAX_BYTES = 4 * 1024 * 1024;

type Props = {
  orderId: string;
  status: string;
  hasResume: boolean;
  paymentConfirmed: boolean;
  submissionConfirmed: boolean;
};

export default function AdminOrderActions({
  orderId,
  status,
  hasResume,
  paymentConfirmed,
  submissionConfirmed,
}: Props) {
  const router = useRouter();

  const busy = useRef(false);

  const fileInput =
    useRef<HTMLInputElement>(null);

  const [loading, setLoading] =
    useState(false);

  const [uploading, setUploading] =
    useState(false);

  const [localStatus, setLocalStatus] =
    useState<string | null>(null);

  const [selectedFile, setSelectedFile] =
    useState<File | null>(null);

  const [error, setError] =
    useState("");

  const [message, setMessage] =
    useState("");

  const currentStatus =
    localStatus ?? status;

  const canStart =
    currentStatus === "submitted" &&
    hasResume &&
    paymentConfirmed &&
    submissionConfirmed;

  const canDeliver =
    currentStatus === "in_progress" &&
    hasResume &&
    paymentConfirmed &&
    submissionConfirmed;

  const isBusy =
    loading || uploading;

  function clearFile() {
    setSelectedFile(null);

    if (fileInput.current) {
      fileInput.current.value = "";
    }
  }

  function selectFile(
    file: File | null
  ) {
    setError("");
    setMessage("");
    setSelectedFile(null);

    if (!file) {
      return;
    }

    if (!/\.(pdf|docx)$/i.test(file.name)) {
      clearFile();

      setError(
        "Please select a PDF or DOCX file."
      );

      return;
    }

    if (file.size === 0) {
      clearFile();

      setError(
        "The selected file is empty."
      );

      return;
    }

    if (file.size > MAX_BYTES) {
      clearFile();

      setError(
        "The completed resume must not exceed 4 MB."
      );

      return;
    }

    setSelectedFile(file);
  }

  function formatFileSize(
    bytes: number
  ) {
    if (bytes < 1024) {
      return `${bytes} bytes`;
    }

    if (bytes < 1024 * 1024) {
      return (
        (bytes / 1024).toFixed(1) +
        " KB"
      );
    }

    return (
      (bytes / (1024 * 1024)).toFixed(2) +
      " MB"
    );
  }

  async function startWorking() {
    if (
      busy.current ||
      !canStart
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Start working on this customer's resume?"
    );

    if (!confirmed) {
      return;
    }

    busy.current = true;

    setLoading(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch(
        "/api/admin/orders/" +
          encodeURIComponent(orderId) +
          "/status",
        {
          method: "POST",

          credentials: "same-origin",

          headers: {
            "Content-Type":
              "application/json",
          },

          body: JSON.stringify({
            status: "in_progress",
          }),

          cache: "no-store",

          signal:
            AbortSignal.timeout(30000),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      if (
        !response.ok ||
        result?.ok !== true ||
        result?.status !== "in_progress"
      ) {
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Unable to update the order."
        );
      }

      setLocalStatus("in_progress");

      setMessage(
        "Order successfully moved to in progress."
      );

      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update the order."
      );
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  async function deliverResume() {
    if (
      busy.current ||
      !canDeliver ||
      !selectedFile
    ) {
      return;
    }

    const confirmed = window.confirm(
      "Deliver this completed resume?\n\n" +
        `File: ${selectedFile.name}\n\n` +
        "The order will be marked as delivered " +
        "and the customer will be able to download " +
        "the completed resume.\n\n" +
        "Existing deliveries cannot be overwritten. " +
        "Please confirm that this is the correct file."
    );

    if (!confirmed) {
      return;
    }

    busy.current = true;

    setUploading(true);
    setError("");
    setMessage("");

    try {
      const form = new FormData();

      form.append(
        "file",
        selectedFile
      );

      const response = await fetch(
        "/api/admin/orders/" +
          encodeURIComponent(orderId) +
          "/deliver",
        {
          method: "POST",

          credentials: "same-origin",

          body: form,

          cache: "no-store",

          signal:
            AbortSignal.timeout(60000),
        }
      );

      const result = await response
        .json()
        .catch(() => null);

      if (
        !response.ok ||
        result?.ok !== true ||
        result?.status !== "delivered"
      ) {
        throw new Error(
          typeof result?.error === "string"
            ? result.error
            : "Unable to confirm delivery. Refresh the order before trying again."
        );
      }

      setLocalStatus("delivered");

      clearFile();

      setMessage(
        "Completed resume uploaded successfully. " +
          "The order has been marked as delivered."
      );

      router.refresh();
    } catch (err) {
      const timedOut =
        err instanceof Error &&
        (
          err.name === "TimeoutError" ||
          err.name === "AbortError"
        );

      setError(
        timedOut
          ? "The request timed out. Refresh the order to check whether delivery succeeded before trying again."
          : err instanceof Error
            ? err.message
            : "Unable to confirm delivery. Refresh the order before trying again."
      );

      router.refresh();
    } finally {
      busy.current = false;
      setUploading(false);
    }
  }

  return (
    <section className="premium-card mt-6 p-6">

      <h2 className="text-lg font-bold text-zinc-900">
        Order actions
      </h2>

      {currentStatus === "pending" ? (
        <p className="mt-3 text-sm text-zinc-500">
          Waiting for customer payment.
          Order processing cannot begin
          until payment is confirmed.
        </p>

      ) : currentStatus === "paid" ? (
        <p className="mt-3 text-sm text-zinc-500">
          Payment has been recorded.
          Waiting for the customer to submit
          their resume and requirements.
        </p>

      ) : currentStatus === "submitted" ? (
        <div className="mt-4">

          <p className="text-sm text-zinc-600">
            Review the customer's resume
            and requirements before starting
            the resume rewrite.
          </p>

          <button
            type="button"
            onClick={startWorking}
            disabled={
              isBusy || !canStart
            }
            className="btn-primary mt-5 inline-flex disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? "Updating order..."
              : "Start working"}
          </button>

          {!canStart && (
            <p className="mt-3 text-sm text-amber-700">
              Payment, submission and
              original resume availability
              must be confirmed before
              processing can begin.
            </p>
          )}

        </div>

      ) : currentStatus === "in_progress" ? (
        <div className="mt-4 space-y-5">

          <div className="rounded-lg border border-purple-200 bg-purple-50 p-4">

            <p className="font-semibold text-purple-800">
              Resume processing in progress
            </p>

            <p className="mt-2 text-sm text-purple-700">
              Upload the completed resume
              when it is ready for delivery.
            </p>

          </div>

          {canDeliver ? (
            <div className="rounded-xl border border-zinc-200 p-5">

              <h3 className="font-semibold text-zinc-900">
                Upload completed resume
              </h3>

              <p className="mt-2 text-sm text-zinc-500">
                Select the professionally
                rewritten resume for this
                customer.
              </p>

              <div className="mt-5 rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50 p-6">

                <label
                  htmlFor="completed-resume"
                  className="block text-sm font-semibold text-zinc-700"
                >
                  Choose completed resume
                </label>

                <input
                  ref={fileInput}
                  id="completed-resume"
                  type="file"
                  accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  disabled={isBusy}
                  onChange={(event) =>
                    selectFile(
                      event.target.files?.[0] ??
                        null
                    )
                  }
                  className="mt-4 block w-full text-sm text-zinc-600 file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-indigo-100 file:px-4 file:py-2 file:font-semibold file:text-indigo-700 hover:file:bg-indigo-200 disabled:opacity-50"
                />

                <p className="mt-3 text-xs text-zinc-500">
                  Accepted formats: PDF and DOCX.
                  Maximum file size: 4 MB.
                </p>

              </div>

              {selectedFile && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-green-200 bg-green-50 p-4">

                  <div className="min-w-0 flex-1">

                    <p className="text-xs font-semibold uppercase tracking-wide text-green-700">
                      Selected file
                    </p>

                    <p className="mt-1 break-all text-sm font-semibold text-green-900">
                      {selectedFile.name}
                    </p>

                    <p className="mt-1 text-xs text-green-700">
                      {formatFileSize(
                        selectedFile.size
                      )}
                    </p>

                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={clearFile}
                    className="text-sm font-medium text-green-800 underline disabled:opacity-50"
                  >
                    Remove
                  </button>

                </div>
              )}

              <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 p-4">

                <p className="text-sm font-semibold text-amber-800">
                  Confirm before delivery
                </p>

                <p className="mt-2 text-sm leading-relaxed text-amber-700">
                  Uploading this file will mark
                  the order as delivered and make
                  the completed resume available
                  to the customer.
                  Existing deliveries cannot be
                  overwritten.
                </p>

              </div>

              <button
                type="button"
                onClick={deliverResume}
                disabled={
                  isBusy ||
                  !selectedFile ||
                  !canDeliver
                }
                className="btn-primary mt-5 inline-flex disabled:cursor-not-allowed disabled:opacity-50"
              >
                {uploading
                  ? "Uploading and delivering..."
                  : "Upload and deliver resume"}
              </button>

              {uploading && (
                <p
                  role="status"
                  className="mt-3 text-sm text-zinc-500"
                >
                  Please wait while the completed
                  resume is uploaded.
                  Do not close this page.
                </p>
              )}

            </div>

          ) : (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">

              <p className="text-sm text-amber-800">
                This order is not currently
                eligible for delivery.
                Check payment confirmation,
                customer requirements and
                original resume availability.
              </p>

            </div>
          )}

        </div>

      ) : currentStatus === "delivered" ? (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 p-4">

          <p className="font-semibold text-green-800">
            Order delivered
          </p>

          <p className="mt-2 text-sm text-green-700">
            This order has been completed.
            The customer can download the
            finished resume from their
            private order page while the
            file remains available.
          </p>

          <p className="mt-3 text-sm text-green-700">
            Existing deliveries cannot be
            overwritten.
          </p>

        </div>

      ) : (
        <p className="mt-3 text-sm text-zinc-500">
          No actions are available for
          this order status.
        </p>
      )}

      {message && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800"
        >
          {message}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </div>
      )}

    </section>
  );
}