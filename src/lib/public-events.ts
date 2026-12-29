// No third-party script or personal payload. A consent manager may opt in and listen.
export function recordPublicEvent(
  name:
    | "project_select"
    | "service_inquiry"
    | "case_study_open"
    | "whatsapp_click"
    | "contact_click"
    | "inquiry_accepted"
    | "booking_requested",
) {
  if (
    document.documentElement.dataset.analyticsConsent !== "granted" ||
    navigator.doNotTrack === "1"
  )
    return;
  window.dispatchEvent(
    new CustomEvent("prolx:public-event", { detail: { name } }),
  );
}
