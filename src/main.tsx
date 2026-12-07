import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import AuthGate from "./AuthGate";
import ReminderWindow from "./ReminderWindow";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "./styles.css";
import "./themes.css";
import "./reminders.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.Fragment>
    {new URLSearchParams(window.location.search).get("window") ===
    "reminder" ? (
      <ReminderWindow />
    ) : (
      <AuthGate><App /></AuthGate>
    )}
  </React.Fragment>,
);
