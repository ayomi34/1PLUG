"use client";

/** Centered error popup used for every error message in the app. */
export default function ErrorPopup({
  message,
  onClose,
  title = "Something went wrong",
}: {
  message: string;
  onClose: () => void;
  title?: string;
}) {
  return (
    <div className="err-overlay" onClick={onClose} role="alertdialog" aria-modal="true">
      <div className="err-popup" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="err-x" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <div className="err-ico" aria-hidden="true">
          !
        </div>
        <div className="err-title">{title}</div>
        <p className="err-msg">{message}</p>
        <button type="button" className="err-btn" onClick={onClose}>
          Got it
        </button>
      </div>
    </div>
  );
}
