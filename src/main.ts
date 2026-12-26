/**
 * Demo entry point. The interactive view arrives in a later phase; for now this
 * just confirms the toolchain is wired up.
 */
const app = document.getElementById("app");
if (app) {
  app.textContent = "telemetry-analyzer: foundation ready.";
}
