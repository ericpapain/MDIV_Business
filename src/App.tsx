import { lazy, Suspense, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, useNavigate, Navigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { LanguageProvider } from "@/i18n/LanguageContext";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "@/components/theme-provider";
import { SiteLayout } from "./components/site/SiteLayout";
import { AdminLayout } from "./components/admin/AdminLayout";
import { BusinessLayout } from "./components/business/BusinessLayout";
import { AuthProvider } from "./contexts/AuthContext";
import { BusinessAuthProvider } from "./contexts/BusinessAuthContext";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { AuthRequiredModal } from "./components/auth/AuthRequiredModal";
import { AnalyticsTracker } from "./components/analytics/AnalyticsTracker";
import { AppErrorBoundary } from "./components/AppErrorBoundary";

// ─── Utilitaire de chargement résilient pour imports asynchrones ──────────────
function lazyWithRetry<T extends React.ComponentType<any>>(
  componentImport: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    try {
      const res = await componentImport();
      sessionStorage.removeItem('chunk_retry_pending');
      return res;
    } catch (error: any) {
      console.warn("Échec de chargement d'un composant, actualisation sans cache...", error);
      const isRetried = sessionStorage.getItem('chunk_retry_pending') === 'true';
      if (!isRetried) {
        sessionStorage.setItem('chunk_retry_pending', 'true');
        window.location.reload();
      }
      throw error;
    }
  });
}

// ─── Critical routes (loaded eagerly) ───────────────────────────────────────
import Home from "./pages/Home";
import NotFound from "./pages/NotFound";
import AdminLogin from "./pages/admin/AdminLogin";
import { Login } from "./pages/auth/Login";
import { Register } from "./pages/auth/Register";
import { Dashboard } from "./pages/auth/Dashboard";
import { ForgotPassword } from "./pages/auth/ForgotPassword";
import { ResetPassword } from "./pages/auth/ResetPassword";

// ─── Site pages (lazy-loaded résilients) ─────────────────────────────────────
const AIBuilder = lazyWithRetry(() => import("./pages/AIBuilder"));
const Result = lazyWithRetry(() => import("./pages/Result"));
const Offers = lazyWithRetry(() => import("./pages/Offers"));
const Experiences = lazyWithRetry(() => import("./pages/Experiences"));
const Events = lazyWithRetry(() => import("./pages/Events"));
const Sejour = lazyWithRetry(() => import("./pages/Sejour"));
const Partners = lazyWithRetry(() => import("./pages/Partners"));
const Media = lazyWithRetry(() => import("./pages/Media"));
const Contact = lazyWithRetry(() => import("./pages/Contact"));
const Avis = lazyWithRetry(() => import("./pages/Avis"));
const EventReplay = lazyWithRetry(() => import("./pages/EventReplay"));
const EventRegistrationPage = lazyWithRetry(() => import("./pages/EventRegistrationPage"));
const EventHubPage = lazyWithRetry(() => import("./pages/EventHubPage"));
const EventLiveDisplayPage = lazyWithRetry(() => import("./pages/EventLiveDisplayPage"));
const EventSelfCheckIn = lazyWithRetry(() => import("./pages/events/EventSelfCheckIn"));
const EventRegiePage = lazyWithRetry(() => import("./pages/admin/EventRegiePage"));
const Charte = lazyWithRetry(() => import("./pages/Charte"));
const SejoursBNE = lazyWithRetry(() => import("./pages/SejoursBNE"));
const AccompagnementBNE = lazyWithRetry(() => import("./pages/AccompagnementBNE"));
const Blog = lazyWithRetry(() => import("./pages/Blog"));
const DemoFlow = lazyWithRetry(() => import("./pages/Demo/DemoFlow"));

// ─── Services IA (Activés pour Démo) ─────────────────────────────────────────
const ServicesIA = lazyWithRetry(() => import("./pages/ServicesIA"));
const ServicesIACategory = lazyWithRetry(() => import("./pages/ServicesIACategory"));
const ServicesIADiagnostic = lazyWithRetry(() => import("./pages/ServicesIADiagnostic"));
const ServicesIADeepDiagnostic = lazyWithRetry(() => import("./pages/ServicesIADeepDiagnostic"));
const ServicesIACalcROI = lazyWithRetry(() => import("./pages/ServicesIACalcROI"));
const ServicesIABenchmark = lazyWithRetry(() => import("./pages/ServicesIABenchmark"));
const ServicesIAMeetings = lazyWithRetry(() => import("./pages/ServicesIAMeetings"));
const ServicesIASummarizer = lazyWithRetry(() => import("./pages/ServicesIASummarizer"));
const ServicesIAEmail = lazyWithRetry(() => import("./pages/ServicesIAEmail"));
const ServicesIAQuote = lazyWithRetry(() => import("./pages/ServicesIAQuote"));
const ServicesIAInvoice = lazyWithRetry(() => import("./pages/ServicesIAInvoice"));
const ServicesIAFollowup = lazyWithRetry(() => import("./pages/ServicesIAFollowup"));
const ServicesIAContent = lazyWithRetry(() => import("./pages/ServicesIAContent"));
const ServicesIALeads = lazyWithRetry(() => import("./pages/ServicesIALeads"));
const ServicesIAProspecting = lazyWithRetry(() => import("./pages/ServicesIAProspecting"));
const ServicesIAMeetingPrep = lazyWithRetry(() => import("./pages/ServicesIAMeetingPrep"));
const ServicesIAAppointments = lazyWithRetry(() => import("./pages/ServicesIAAppointments"));
const ServicesIAPricing = lazyWithRetry(() => import("./pages/ServicesIAPricing"));
const ServicesIADashboard = lazyWithRetry(() => import("./pages/ServicesIADashboard"));
const PublicClientBooking = lazyWithRetry(() => import("./pages/PublicClientBooking"));

// ─── Admin pages (lazy-loaded) ───────────────────────────────────────────────
const AdminDashboard = lazyWithRetry(() => import("./pages/admin/AdminDashboard"));
const AdminMembers = lazyWithRetry(() => import("./pages/admin/AdminMembers"));
const AdminPartners = lazyWithRetry(() => import("./pages/admin/AdminPartners"));
const AdminReviews = lazyWithRetry(() => import("./pages/admin/AdminReviews"));
const AdminVideos = lazyWithRetry(() => import("./pages/admin/AdminVideos"));
const AdminEvents = lazyWithRetry(() => import("./pages/admin/AdminEvents"));
const AdminSejours = lazyWithRetry(() => import("./pages/admin/AdminSejours"));
const AdminPricing = lazyWithRetry(() => import("./pages/admin/AdminPricing"));
const AdminReplays = lazyWithRetry(() => import("./pages/admin/AdminReplays"));
const AdminAmbassadors = lazyWithRetry(() => import("./pages/admin/AdminAmbassadors"));
const AdminApplications = lazyWithRetry(() => import("./pages/admin/AdminApplications"));
const AdminPerformance = lazyWithRetry(() => import("./pages/admin/AdminPerformance"));
const AdminAISettings = lazyWithRetry(() => import("./pages/admin/AdminAISettings"));
const AdminAIGovernance = lazyWithRetry(() => import("./pages/AdminAIGovernance"));
const AdminHeroNews = lazyWithRetry(() => import("./pages/admin/AdminHeroNews"));
const AdminHeroCMS = lazyWithRetry(() => import("./pages/admin/AdminHeroCMS"));
const AdminOrganizations = lazyWithRetry(() => import("./pages/admin/AdminOrganizations"));
const AdminBlog = lazyWithRetry(() => import("./pages/admin/AdminBlog"));
const BlogPost = lazyWithRetry(() => import("./pages/BlogPost"));

// ─── Espace Business Multi-Organisations ──────────────────────────────────────
const BusinessLogin = lazyWithRetry(() => import("./pages/business/BusinessLogin"));
const BusinessDashboard = lazyWithRetry(() => import("./pages/business/BusinessDashboard"));
const BusinessEvents = lazyWithRetry(() => import("./pages/business/BusinessEvents"));
const BusinessOrganization = lazyWithRetry(() => import("./pages/business/BusinessOrganization"));
const BusinessSettings = lazyWithRetry(() => import("./pages/business/BusinessSettings"));

// ─── Module Café Rencontre ───────────────────────────────────────────────────
const PublicCafeRencontrePage = lazyWithRetry(() => import("./pages/cafe-rencontre/PublicCafeRencontrePage"));
const AdminCafeRencontreCampaigns = lazyWithRetry(() => import("./pages/admin/cafe-rencontre/AdminCafeRencontreCampaigns"));
const AdminCafeRencontreCampaignDetail = lazyWithRetry(() => import("./pages/admin/cafe-rencontre/AdminCafeRencontreCampaignDetail"));
const AdminCafeRencontreRequests = lazyWithRetry(() => import("./pages/admin/cafe-rencontre/AdminCafeRencontreRequests"));

// ─── Loading fallback ─────────────────────────────────────────────────────────
const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="w-8 h-8 border-2 border-gold border-t-transparent rounded-full animate-spin" />
  </div>
);

const queryClient = new QueryClient();

const AuthExplorerListener = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent;
      setMessage(customEvent.detail || "Action refusée : Vous devez créer un compte ou vous connecter pour sauvegarder vos données.");
      setIsOpen(true);
    };
    window.addEventListener('auth-explorer-blocked', handler);
    return () => window.removeEventListener('auth-explorer-blocked', handler);
  }, []);

  return (
    <AuthRequiredModal 
      isOpen={isOpen} 
      onClose={() => setIsOpen(false)} 
      description={message}
    />
  );
};

const App = () => (
  <AppErrorBoundary>
    <LanguageProvider>
      <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <AuthProvider>
              <BusinessAuthProvider>
              <BrowserRouter>
                <AnalyticsTracker />
                <AuthExplorerListener />
                <Suspense fallback={<PageLoader />}>
                  <Routes>
                    {/* Live Stage Displays (1920x1080 sans chrome standard) */}
                    <Route path="/evenements/:id/live" element={<EventLiveDisplayPage />} />
                    <Route path="/live/:id" element={<EventLiveDisplayPage />} />

                    {/* Borne Mobile Self-Check-in de Présence (QR Entrée de salle) */}
                    <Route path="/evenements/:id/presence" element={<EventSelfCheckIn />} />
                    <Route path="/evenements/:eventId/presence" element={<EventSelfCheckIn />} />
                    <Route path="/checkin/:id" element={<EventSelfCheckIn />} />
                    <Route path="/checkin/:eventId" element={<EventSelfCheckIn />} />

                    <Route element={<SiteLayout />}>
                      {/* 1. Routes publiques (accessibles sans connexion) */}
                      <Route path="/" element={<Home />} />

                      {/* Services IA (Activés pour Démo) */}
                      <Route path="/services-ia" element={<ServicesIA />} />
                      <Route path="/services-ia/dashboard" element={<ServicesIADashboard />} />
                      <Route path="/services-ia/diagnostic" element={<ServicesIADiagnostic />} />
                      <Route path="/services-ia/diagnostic/login" element={<Login />} />
                      <Route path="/services-ia/diagnostic/register" element={<Register />} />
                      <Route path="/diagnostic-ia" element={<ServicesIADiagnostic />} />
                      <Route path="/services-ia/deep-diagnostic" element={<ServicesIADeepDiagnostic />} />
                      <Route path="/services-ia/calc-roi" element={<ServicesIACalcROI />} />
                      <Route path="/services-ia/benchmark" element={<ServicesIABenchmark />} />
                      <Route path="/services-ia/comptes-rendus" element={<ServicesIAMeetings />} />
                      <Route path="/services-ia/resume-documents" element={<ServicesIASummarizer />} />
                      <Route path="/services-ia/assistant-email" element={<ServicesIAEmail />} />
                      <Route path="/services-ia/devis" element={<ServicesIAQuote />} />
                      <Route path="/services-ia/devis-automatique" element={<ServicesIAQuote />} />
                      <Route path="/services-ia/factures" element={<ServicesIAInvoice />} />
                      <Route path="/services-ia/verificateur-factures" element={<ServicesIAInvoice />} />
                      <Route path="/services-ia/relances" element={<ServicesIAFollowup />} />
                      <Route path="/services-ia/generateur-contenu" element={<ServicesIAContent />} />
                      <Route path="/services-ia/generateur-leads" element={<ServicesIALeads />} />
                      <Route path="/services-ia/prospection-email" element={<ServicesIAProspecting />} />
                      <Route path="/services-ia/prepa-reunion" element={<ServicesIAMeetingPrep />} />
                      <Route path="/services-ia/rdv" element={<ServicesIAAppointments />} />
                      <Route path="/services-ia/tarifs" element={<ServicesIAPricing />} />
                      <Route path="/tarifs" element={<ServicesIAPricing />} />
                      <Route path="/services-ia/:category" element={<ServicesIACategory />} />

                      {/* Présentation, Témoignages & Événements */}
                      <Route path="/contact" element={<Contact />} />
                      <Route path="/avis" element={<Avis />} />
                      <Route path="/partenaires" element={<Partners />} />
                      <Route path="/media" element={<Media />} />
                      <Route path="/evenements" element={<Events />} />
                      <Route path="/evenements/:id" element={<EventHubPage />} />
                      <Route path="/evenements/:id/reserver" element={<EventHubPage />} />
                      <Route path="/evenements/:id/tombola" element={<EventHubPage />} />
                      <Route path="/evenements/:id/networking" element={<EventHubPage />} />
                      <Route path="/evenements/:id/pitches" element={<EventHubPage />} />
                      <Route path="/evenements/:id/inscription" element={<EventRegistrationPage />} />
                      <Route path="/inscription/:id" element={<EventRegistrationPage />} />
                      <Route path="/sejour" element={<Sejour />} />
                      <Route path="/offres" element={<Offers />} />
                      <Route path="/offers" element={<Navigate to="/offres" replace />} />
                      <Route path="/sejours-bne" element={<SejoursBNE />} />
                      <Route path="/accompagnement-bne" element={<AccompagnementBNE />} />
                      <Route path="/revivre/:id" element={<EventReplay />} />
                      <Route path="/blog" element={<Blog />} />
                      <Route path="/blog/:id" element={<BlogPost />} />
                      <Route path="/demo" element={<DemoFlow />} />
                      <Route path="/charte" element={<Charte />} />
                      <Route path="/charte-bne" element={<Charte />} />

                      {/* Authentification & Inscription */}
                      <Route path="/login" element={<Login />} />
                      <Route path="/register" element={<Register />} />
                      <Route path="/forgot-password" element={<ForgotPassword />} />
                      <Route path="/reset-password" element={<ResetPassword />} />

                      {/* Prise de rendez-vous en ligne (Expérience client publique) */}
                      <Route path="/rdv/:token" element={<PublicClientBooking />} />
                      <Route path="/rdv" element={<PublicClientBooking />} />
                      <Route path="/reserver/:token" element={<PublicClientBooking />} />
                      <Route path="/reserver" element={<PublicClientBooking />} />

                      {/* Module Café Rencontre - Prise de RDV 30 min (QR Code diapositive) */}
                      <Route path="/cafe-rencontre/:slug" element={<PublicCafeRencontrePage />} />

                      {/* 2. Routes protégées : Outils métier, Tableau de bord, Espace de travail */}
                      <Route element={<ProtectedRoute />}>
                        <Route path="/dashboard" element={<Dashboard />} />
                        <Route path="/dasbord" element={<Navigate to="/dashboard" replace />} />
                        <Route path="/experience" element={<AIBuilder />} />
                        <Route path="/resultat" element={<Result />} />
                        <Route path="/experiences" element={<Experiences />} />
                      </Route>
                    </Route>

                    {/* 3. Espace Administration (sécurisé par AdminLayout & /api-auth.php) */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route path="/admin" element={<AdminLayout />}>
                        <Route index element={<AdminDashboard />} />
                        <Route path="organizations" element={<AdminOrganizations />} />
                        <Route path="hero-cms" element={<AdminHeroCMS />} />
                        <Route path="blog" element={<AdminBlog />} />
                        <Route path="actualites" element={<AdminHeroNews />} />
                        <Route path="performance" element={<AdminPerformance />} />
                        <Route path="members" element={<AdminMembers />} />
                        <Route path="partners" element={<AdminPartners />} />
                        <Route path="videos" element={<AdminVideos />} />
                        <Route path="events" element={<AdminEvents />} />
                        <Route path="events/:id/regie" element={<EventRegiePage />} />
                        <Route path="cafe-rencontre" element={<AdminCafeRencontreCampaigns />} />
                        <Route path="cafe-rencontre/campagnes/:id" element={<AdminCafeRencontreCampaignDetail />} />
                        <Route path="cafe-rencontre/demandes" element={<AdminCafeRencontreRequests />} />
                        <Route path="sejours" element={<AdminSejours />} />
                        <Route path="reviews" element={<AdminReviews />} />
                        <Route path="tarification" element={<AdminPricing />} />
                        <Route path="replays" element={<AdminReplays />} />
                        <Route path="ambassadors" element={<AdminAmbassadors />} />
                        <Route path="demandes" element={<AdminApplications />} />
                        <Route path="ai-settings" element={<AdminAISettings />} />
                        <Route path="ai-governance" element={<AdminAIGovernance />} />
                    </Route>

                    {/* 4. Espace Business Organisations (sécurisé par BusinessLayout & /api/business_auth.php) */}
                    <Route path="/business/login" element={<BusinessLogin />} />
                    <Route path="/business" element={<BusinessLayout />}>
                        <Route index element={<BusinessDashboard />} />
                        <Route path="events" element={<BusinessEvents />} />
                        <Route path="cafe-rencontre" element={<AdminCafeRencontreCampaigns mode="business" />} />
                        <Route path="cafe-rencontre/campagnes/:id" element={<AdminCafeRencontreCampaignDetail mode="business" />} />
                        <Route path="cafe-rencontre/demandes" element={<AdminCafeRencontreRequests mode="business" />} />
                        <Route path="organization" element={<BusinessOrganization />} />
                        <Route path="settings" element={<BusinessSettings />} />
                    </Route>

                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </BrowserRouter>
              </BusinessAuthProvider>
            </AuthProvider>
          </TooltipProvider>
        </QueryClientProvider>
      </ThemeProvider>
    </LanguageProvider>
  </AppErrorBoundary>
);

export default App;
