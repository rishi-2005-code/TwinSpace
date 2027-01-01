import { createRoot } from "react-dom/client"
import App from "./App"
import "./style.css"
import "./operations/operations.css"

createRoot(document.querySelector("#root")!).render(<App />)
