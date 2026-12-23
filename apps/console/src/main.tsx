import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import App from "./App.tsx"
import "./index.css"

if (import.meta.env.VITE_USE_MOCK_API === "true") {
  console.warn(
    "%c MOCK API %c auth + platform only — data explorer still needs real backends",
    "background:#2563eb;color:#fff;padding:2px 8px;border-radius:4px 0 0 4px;font-weight:700;",
    "background:#1e3a8a;color:#fff;padding:2px 8px;border-radius:0 4px 4px 0;"
  )
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
