import React, { lazy, Suspense, useEffect, useState } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { CookieProvider } from "@/features/cookies/CookieProvider";
import CookieBanner from "@/features/cookies/CookieBanner";
import StagingAnalytics from "@/features/analytics/StagingAnalytics";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/features/auth/AuthProvider";
import RequireBrandAuth from "@/features/auth/RequireBrandAuth";
import { I18nProvider } from "@/features/i18n/I18nProvider";
import ScrollToTop from "./components/ScrollToTop";
import BackToTop from "./components/ui/BackToTop";
import Layout from "./components/layout/Layout";
import AdminLayout from "./components/admin/AdminLayout";
import RequireCatalogueEditor from "./components/admin/RequireCatalogueEditor";
import { ENV } from "./config/env";

// Homepage loaded eagerly — it's the landing route
import Index from "./pages/Index";
import DesignerStudioLogin from "./pages/DesignerStudioLogin";
import AdminLogin from "./pages/admin/AdminLogin";

// All other routes lazy-loaded to reduce initial JS bundle
const loadAbout = () => import("./pages/About");
const loadProducts = () => import("./pages/Products");
const loadProductDetail = () => import("./pages/ProductDetail");
const loadSustainability = () => import("./pages/Sustainability");
const loadNews = () => import("./pages/News");
const loadNewsDetail = () => import("./pages/NewsDetail");
const loadDesignerStudio = () => import("./pages/DesignerStudio");
const loadDesignerStudioTrimLibrary = () => import("./pages/DesignerStudioTrimLibrary");
const loadDesignerStudioDesigns = () => import("./pages/DesignerStudioDesigns");
const loadEditorRoute = () => import("./features/editor/EditorRoute");
const LocalModelPreview = lazy(() => import("./features/editor/pages/LocalModelPreview"));
const Sales = lazy(() => import("./features/sales/Sales"));
const MaterialCalibration = lazy(() => import("./features/editor/pages/MaterialCalibration"));
const loadDesignerStudioWorkspace = () => import("./pages/DesignerStudioWorkspace");
const loadComposerPage = () => import("./features/designer/pages/ComposerPage");
const loadPresentationPage = () => import("./features/designer/pages/PresentationPage");
const loadBrochures = () => import("./pages/Brochures");
const loadBrochureViewer = () => import("./pages/BrochureViewer");
const loadContact = () => import("./pages/Contact");
const loadPrivacyPolicy = () => import("./pages/PrivacyPolicy");
const loadTermsOfService = () => import("./pages/TermsOfService");
const loadNotFound = () => import("./pages/NotFound");
const loadCookiePolicy = () => import("./pages/CookiePolicy");
const loadOurStory = () => import("./pages/about/OurStory");
const loadFactory = () => import("./pages/about/Factory");
const loadCertificates = () => import("./pages/about/Certificates");
const loadProduction = () => import("./pages/Production");
const Members = lazy(()=>import("./pages/admin/Members"));
const loadAdminProducts = () => import("./pages/admin/AdminProducts");
const loadAdminProductEditor = () => import("./pages/admin/AdminProductEditor");
const loadAdminTaxonomy = () => import("./pages/admin/AdminTaxonomy");
const loadAdminFinishes = () => import("./pages/admin/AdminFinishes");

const About = lazy(loadAbout);
const Products = lazy(loadProducts);
const ProductDetail = lazy(loadProductDetail);
const Sustainability = lazy(loadSustainability);
const News = lazy(loadNews);
const NewsDetail = lazy(loadNewsDetail);
const DesignerStudio = lazy(loadDesignerStudio);
const DesignerStudioTrimLibrary = lazy(loadDesignerStudioTrimLibrary);
const DesignerStudioDesigns = lazy(loadDesignerStudioDesigns);
const EditorRoute = lazy(loadEditorRoute);
const DesignerStudioWorkspace = lazy(loadDesignerStudioWorkspace);
const ComposerPage = lazy(loadComposerPage);
const PresentationPage = lazy(loadPresentationPage);
const Brochures = lazy(loadBrochures);
const BrochureViewer = lazy(loadBrochureViewer);
const Contact = lazy(loadContact);
const PrivacyPolicy = lazy(loadPrivacyPolicy);
const TermsOfService = lazy(loadTermsOfService);
const NotFound = lazy(loadNotFound);
const CookiePolicy = lazy(loadCookiePolicy);
const OurStory = lazy(loadOurStory);
const Factory = lazy(loadFactory);
const Certificates = lazy(loadCertificates);
const Production = lazy(loadProduction);
const AdminProducts = lazy(loadAdminProducts);
const AdminProductEditor = lazy(loadAdminProductEditor);
const AdminTaxonomy = lazy(loadAdminTaxonomy);
const AdminFinishes = lazy(loadAdminFinishes);
const ModelPreview = lazy(() => import("./pages/ModelPreview"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 10 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AppErrorFallback() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-lg font-light tracking-wide text-foreground">Something went wrong.</h1>
      <p className="text-sm text-muted-foreground max-w-md">
        Please reload the page. If the issue persists, contact support.
      </p>
      <button
        onClick={() => window.location.reload()}
        className="text-xs px-6 py-2 border border-foreground text-foreground hover:bg-foreground hover:text-background transition-colors"
      >
        Reload
      </button>
    </div>
  );
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return <AppErrorFallback />;
    }
    return this.props.children;
  }
}

function RouteSkeleton() {
  return (
    <div className="min-h-[45vh] px-6 lg:px-8 py-16">
      <div className="max-w-7xl mx-auto">
        <div className="h-3 w-40 bg-secondary animate-pulse rounded mb-6" />
        <div className="h-24 w-full bg-secondary animate-pulse rounded mb-4" />
        <div className="h-24 w-full bg-secondary animate-pulse rounded mb-4" />
        <div className="h-24 w-3/4 bg-secondary animate-pulse rounded" />
      </div>
    </div>
  );
}

// Delay the skeleton so fast chunk loads (<180ms) never paint it — eliminates the
// brief blink users perceive on navigation. Slow loads still get the skeleton.
function RouteTransitionFallback() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShow(true), 180);
    return () => window.clearTimeout(id);
  }, []);
  if (!show) return null;
  return <RouteSkeleton />;
}

function withRouteSuspense(element: React.ReactElement) {
  return <Suspense fallback={<RouteTransitionFallback />}>{element}</Suspense>;
}

/** P15 D1: preserve `?tab=…` (and any other search params) when redirecting
 *  the legacy /designer-studio/dashboard path to /designer-studio/workspace. */
function WorkspaceRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`/designer-studio/workspace${search}${hash}`} replace />;
}

/** Bare `/designer-studio/editor` → `/new`, mapping the legacy `?slug=` to `?product=` (R3). */
function EditorBareRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const product = params.get("product") ?? params.get("slug");
  const qs = product ? `?product=${encodeURIComponent(product)}` : "";
  return <Navigate to={`/designer-studio/editor/new${qs}`} replace />;
}

function RouteAndNetworkWarmup() {
  useEffect(() => {
    const href = new URL(ENV.SUPABASE_URL).origin;
    const linkTags: HTMLLinkElement[] = [];

    const addLink = (rel: "preconnect" | "dns-prefetch") => {
      const link = document.createElement("link");
      link.rel = rel;
      link.href = href;
      if (rel === "preconnect") {
        link.crossOrigin = "anonymous";
      }
      document.head.appendChild(link);
      linkTags.push(link);
    };

    addLink("preconnect");
    addLink("dns-prefetch");

    return () => {
      linkTags.forEach((link) => link.remove());
    };
  }, []);

  return null;
}

const App = () => (
  <I18nProvider>
    <CookieProvider>
      <CookieBanner />
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <StagingAnalytics />
            <AuthProvider>
              <RouteAndNetworkWarmup />
              <ScrollToTop />
              <BackToTop />
              <ErrorBoundary>
                <Routes>
                  {import.meta.env.DEV && <Route path="/designer-studio/calibration/g1" element={withRouteSuspense(<MaterialCalibration />)} />}
                  {/* /admin sits outside the customer-facing Layout (no Header/Footer) —
                      its own shell, its own login, gated on catalogue_editors. */}
                  <Route path="/admin/login" element={<AdminLogin />} />
                  <Route path="/model-preview" element={withRouteSuspense(<ModelPreview />)} />
                  <Route
                    path="/admin"
                    element={
                      <RequireCatalogueEditor>
                        <AdminLayout />
                      </RequireCatalogueEditor>
                    }
                  >
                    <Route index element={<Navigate to="products" replace />} />
                    <Route path="enquiries" element={withRouteSuspense(<Sales staff />)} />
                    <Route path="members" element={withRouteSuspense(<Members />)} />
                    <Route path="material-lab" element={withRouteSuspense(<MaterialCalibration />)} />
                    <Route path="artwork" element={withRouteSuspense(<AdminProducts />)} />
                    <Route path="products" element={withRouteSuspense(<AdminProducts />)} />
                    <Route path="products/new" element={withRouteSuspense(<AdminProductEditor />)} />
                    <Route path="products/:id" element={withRouteSuspense(<AdminProductEditor />)} />
                    <Route path="taxonomy" element={withRouteSuspense(<AdminTaxonomy />)} />
                    <Route path="finishes" element={withRouteSuspense(<AdminFinishes />)} />
                  </Route>
                  <Route element={<Layout />}>
                    <Route path="/" element={<Index />} />
                    <Route path="/about" element={withRouteSuspense(<About />)} />
                    <Route path="/about/our-story" element={withRouteSuspense(<OurStory />)} />
                    <Route path="/about/factory" element={withRouteSuspense(<Factory />)} />
                    <Route path="/about/certificates" element={withRouteSuspense(<Certificates />)} />
                    <Route path="/about/sustainability" element={<Navigate to="/sustainability" replace />} />
                    <Route path="/products" element={withRouteSuspense(<Products />)} />
                    <Route path="/products/:slug" element={withRouteSuspense(<ProductDetail />)} />
                    <Route path="/sustainability" element={withRouteSuspense(<Sustainability />)} />
                    <Route path="/production" element={withRouteSuspense(<Production />)} />
                    <Route path="/news" element={withRouteSuspense(<News />)} />
                    <Route path="/news/:id" element={withRouteSuspense(<NewsDetail />)} />
                    <Route path="/ecollections" element={withRouteSuspense(<Brochures />)} />
                    <Route path="/ecollections/:slug" element={withRouteSuspense(<BrochureViewer />)} />
                    <Route path="/designer-studio" element={withRouteSuspense(<DesignerStudio />)} />
                    <Route path="/designer-studio/trim-library" element={withRouteSuspense(<DesignerStudioTrimLibrary />)} />
                    <Route path="/designer-studio/login" element={withRouteSuspense(<DesignerStudioLogin />)} />
                    <Route path="/designer-studio/enquiries" element={withRouteSuspense(<Sales />)} />
                    <Route path="/designer-studio/designs" element={withRouteSuspense(<DesignerStudioDesigns />)} />
                    <Route path="/designer-studio/editor" element={<EditorBareRedirect />} />
                    <Route path="/designer-studio/editor/new" element={withRouteSuspense(<EditorRoute />)} />
                    <Route path="/designer-studio/editor/preview" element={withRouteSuspense(<LocalModelPreview />)} />
                    <Route path="/designer-studio/editor/:designId" element={withRouteSuspense(<EditorRoute />)} />
                    <Route path="/designer-studio/products/:slug" element={withRouteSuspense(<ProductDetail />)} />
                    <Route
                      path="/designer-studio/workspace"
                      element={<RequireBrandAuth>{withRouteSuspense(<DesignerStudioWorkspace />)}</RequireBrandAuth>}
                    />
                    {/* Backward-compat: external bookmarks to the old /dashboard path
                        survive transparently, preserving any ?tab=… params (P15 D1). */}
                    <Route
                      path="/designer-studio/dashboard"
                      element={<WorkspaceRedirect />}
                    />
                    <Route
                      path="/designer-studio/compose/:sessionId"
                      element={<RequireBrandAuth>{withRouteSuspense(<ComposerPage />)}</RequireBrandAuth>}
                    />
                    <Route
                      path="/designer-studio/present/:sessionId"
                      element={<RequireBrandAuth>{withRouteSuspense(<PresentationPage />)}</RequireBrandAuth>}
                    />
                    <Route path="/contact" element={withRouteSuspense(<Contact />)} />
                    <Route path="/privacy-policy" element={withRouteSuspense(<PrivacyPolicy />)} />
                    <Route path="/terms-of-service" element={withRouteSuspense(<TermsOfService />)} />
                    <Route path="/cookie-policy" element={withRouteSuspense(<CookiePolicy />)} />
                    {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                    <Route path="*" element={withRouteSuspense(<NotFound />)} />
                  </Route>
                </Routes>
              </ErrorBoundary>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </CookieProvider>
  </I18nProvider>
);

export default App;
