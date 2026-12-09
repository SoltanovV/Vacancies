import {createRoot} from "react-dom/client";
import Dashboard from "./dashboard";
import "./globals.css";
import "./appearance.css";
import "./controls.css";
createRoot(document.getElementById("root")!).render(<Dashboard/>);
