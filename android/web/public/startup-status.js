(() => {
  let failed = false;
  window.startupFailed = (message) => {
    if (failed || !document.querySelector(".loading")) return;
    failed = true;
    const status = document.querySelector("#loading-status");
    if (status) status.textContent = "Could not finish loading: " + message;
    const section = document.querySelector(".loading");
    if (section && !section.querySelector("button")) {
      const button = document.createElement("button");
      button.textContent = "Retry loading";
      button.onclick = () => location.reload();
      section.append(button);
    }
  };
  addEventListener("error", (e) => {
    if (document.querySelector(".loading"))
      window.startupFailed(e.message || "A required game file could not load.");
  });
  addEventListener("unhandledrejection", (e) => {
    if (document.querySelector(".loading"))
      window.startupFailed(e.reason?.message || "Connection interrupted.");
  });
  setTimeout(() => {
    const section = document.querySelector(".loading");
    if (section && !section.querySelector("button")) {
      const button = document.createElement("button");
      button.textContent = "Loading taking too long? Retry";
      button.onclick = () => location.reload();
      section.append(button);
    }
  }, 45000);
})();
