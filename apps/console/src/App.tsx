import { BrowserRouter, Navigate, Outlet, Route, Routes, useParams } from "react-router-dom"
import { QueryClientProvider } from "@tanstack/react-query"
import { useTranslation } from "react-i18next"
import { queryClient } from "@/lib/query-client"
import {
  A11yLabelsProvider,
  ThemeProvider,
  ToastProvider,
  TooltipProvider,
} from "@sb0rka/ui"
import { ConfirmDialogProvider } from "@/components/confirm-dialog-provider"
import { AuthProvider, RequireAuth } from "@/features/auth/auth-provider"
import { AppLayout } from "@/components/layout/app-layout"
import { AccountEntryRoute } from "@/features/quick-start/account-entry-route"
import { QuickStartPage } from "@/features/quick-start/quick-start-page"
import { ProjectsPage } from "@/features/projects/projects-page"
import { ProjectDetailPage } from "@/features/projects/project-detail-page"
import { OrganizationsPage } from "@/features/organizations/organizations-page"
import { OrganizationPage } from "@/features/organizations/organization-page"
import {
  OrganizationInvitationEntry,
  OrganizationInvitationPage,
} from "@/features/organizations/organization-invitation-page"
import { DatabaseDetailPage } from "@/features/projects/database-detail-page"
import { DatabaseQueryPage } from "@/features/projects/database-query-page"
import { MetricDetailPage } from "@/features/projects/metric-detail-page"
import { PlansPage } from "@/features/subscription/plans-page"
import { ReceiptsPage } from "@/features/subscription/receipts-page"
import { SubscriptionPage } from "@/features/subscription/subscription-page"
import { IntegrationsPage } from "@/features/integrations/integrations-page"
import { ProfilePage } from "@/features/user/profile-page"
import { LoginPage } from "@/features/auth/login-page"
import { RegisterPage } from "@/features/auth/register-page"
import { ConsentEntry } from "@/features/auth/consent-page"
import { MobileDataExplorerPage } from "./features/projects/mobile-data-explorer-page"
import { databasesEnabled, isCommunityEdition, quickStartEnabled, usePlatformInfo } from "@/features/system/info"
import "@/lib/i18n"

function SubscriptionGate() {
  const info = usePlatformInfo()
  if (info.isPending) return null
  if (isCommunityEdition(info.data)) return <Navigate to="/projects" replace />
  return <Outlet />
}

function DatabasesDisabledRedirect() {
  const { id } = useParams<{ id: string }>()
  return <Navigate to={id ? `/projects/${id}?tab=overview` : "/projects"} replace />
}

export default function App() {
  const { t } = useTranslation()
  const consentRequested = window.location.pathname === "/" &&
    new URLSearchParams(window.location.search).has("consent_request_id")

  // Static hosting cannot set frame-ancestors; framed consent never mounts or loads data.
  if (consentRequested && window.top !== window.self) {
    return <p role="alert" className="p-6">{t("auth.consent.framed")}</p>
  }

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider defaultTheme="system">
          <A11yLabelsProvider
            labels={{
              close: t("common.a11y.close"),
              dismissToast: t("common.a11y.dismissToast"),
              toggleTheme: t("header.toggleTheme"),
            }}
          >
            <TooltipProvider delayDuration={300}>
              <ToastProvider>
                <ConfirmDialogProvider>
                  <BrowserRouter>
                    <Routes>
                      <Route path="/" element={<ConsentEntry />} />
                      <Route path="/login" element={<LoginPage />} />
                      <Route path="/register" element={<RegisterPage />} />
                      <Route path="/organizations/:id/invites/accept" element={<OrganizationInvitationEntry />}>
                        <Route element={<AppLayout />}>
                          <Route index element={<OrganizationInvitationPage />} />
                        </Route>
                      </Route>
                      <Route element={<RequireAuth />}>
                        <Route
                          path="/projects/:id/mobile-data-explorer"
                          element={
                            databasesEnabled ? <MobileDataExplorerPage /> : <DatabasesDisabledRedirect />
                          }
                        />
                        <Route element={<AppLayout />}>
                          {quickStartEnabled && <Route path="/quick-start" element={<QuickStartPage />} />}
                          <Route element={<AccountEntryRoute />}>
                            <Route path="/projects" element={<ProjectsPage />} />
                          </Route>
                          <Route path="/organizations" element={<OrganizationsPage />} />
                          <Route path="/organizations/:id" element={<OrganizationPage />} />
                          <Route element={<SubscriptionGate />}>
                            <Route path="/subscription" element={<SubscriptionPage />} />
                            <Route path="/subscription/plans" element={<PlansPage />} />
                            <Route path="/subscription/receipts" element={<ReceiptsPage />} />
                          </Route>
                          <Route path="/integrations" element={<IntegrationsPage />} />
                          <Route path="/profile" element={<ProfilePage />} />
                          <Route path="/projects/:id" element={<ProjectDetailPage />} />
                          <Route
                            path="/projects/:id/databases/:resourceId/query"
                            element={
                              databasesEnabled ? <DatabaseQueryPage /> : <DatabasesDisabledRedirect />
                            }
                          />
                          <Route
                            path="/projects/:id/databases/:resourceId"
                            element={
                              databasesEnabled ? <DatabaseDetailPage /> : <DatabasesDisabledRedirect />
                            }
                          />
                          <Route
                            path="/projects/:id/metrics/:metric"
                            element={
                              databasesEnabled ? <MetricDetailPage /> : <DatabasesDisabledRedirect />
                            }
                          />
                          <Route path="*" element={<Navigate to="/projects" replace />} />
                        </Route>
                      </Route>
                    </Routes>
                  </BrowserRouter>
                </ConfirmDialogProvider>
              </ToastProvider>
            </TooltipProvider>
          </A11yLabelsProvider>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  )
}
