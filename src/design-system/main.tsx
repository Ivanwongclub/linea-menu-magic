import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import "@/index.css";
import { ErpWorkspace } from "./ErpWorkspace";
import "./gallery.css";
import "./erp.css";

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <TooltipProvider>
      <ErpWorkspace />
      <Toaster theme="light" />
    </TooltipProvider>
  </BrowserRouter>,
);
