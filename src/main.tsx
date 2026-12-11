import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";

// The macOS window draws its traffic lights over the sidebar; leave room for them only there
document.documentElement.dataset.platform = /Mac/i.test(navigator.userAgent) ? "mac" : "other";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
