import { userIdentifier } from "./user-identifier"
import { apiRequest, getAuthBaseUrl, refresh, requestLogin, requestSessionEnd } from "@/lib/api-client"
import { getToken } from "@/lib/auth-store"

interface VerifyEmailCheckResponse {
  email: string
  verified: boolean
  verified_at: string | null
}

interface VerifyEmailSendResponse {
  verification_id: string
  expires_at: string
}

export interface User {
  id: string
  username: string
  email: string
  phone?: number
  created_at: string
  updated_at: string
}

export interface LoginCredentials {
  login: string
  password: string
}

export interface SignupData {
  username: string
  email: string
  password: string
  invite_token?: string
  captcha_token: string
}

const OIDC_CONTINUE_PATH = "/oauth2/login/continue"

/**
 * Extracts the opaque auth_request_id from the auth service's `return_to`
 * parameter. Returns null unless `return_to` points exactly at the auth
 * service's OIDC continuation endpoint with a single auth_request_id param,
 * so the id is never derived from (or sent to) any other origin.
 */
export function getOidcAuthRequestId(returnTo: string | null): string | null {
  if (!returnTo || returnTo.length > 4096) return null

  try {
    const target = new URL(returnTo)
    const authBase = new URL(getAuthBaseUrl())
    const keys = [...target.searchParams.keys()]
    const requestIds = target.searchParams.getAll("auth_request_id")

    if (
      target.origin !== authBase.origin ||
      target.pathname !== OIDC_CONTINUE_PATH ||
      target.hash !== "" ||
      target.username !== "" ||
      target.password !== "" ||
      keys.length !== 1 ||
      keys[0] !== "auth_request_id" ||
      requestIds.length !== 1 ||
      requestIds[0] === ""
    ) {
      return null
    }

    return requestIds[0]
  } catch {
    return null
  }
}

export async function continueOidcLogin(authRequestId: string): Promise<string> {
  const response = await apiRequest<{ redirect_to: string }>({
    method: "POST",
    path: OIDC_CONTINUE_PATH,
    json: { auth_request_id: authRequestId },
  })

  const target = new URL(response.redirect_to)
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    throw new Error("Invalid OIDC continuation redirect")
  }
  return target.toString()
}

export async function verifyEmailCheck(): Promise<VerifyEmailCheckResponse> {
  return apiRequest<VerifyEmailCheckResponse>({
    path: "/identity/users/me/verifications/email",
  })
}

export async function verifyEmailSend(): Promise<VerifyEmailSendResponse> {
  return apiRequest<VerifyEmailSendResponse>({
    method: "POST",
    path: "/identity/users/me/verifications/email",
  })
}

export async function verifyEmailConfirm(
  verification_id: string,
  code: string,
): Promise<void> {
  return apiRequest<void>({
    method: "POST",
    path: "/identity/users/me/verifications/email/confirm",
    json: {
      verification_id,
      code,
    },
  })
}

export async function login(credentials: LoginCredentials): Promise<User> {
  const json: Record<string, string> = {
    password: credentials.password,
    ...userIdentifier(credentials.login),
  }

  const generation = await requestLogin(json)
  return apiRequest<User>({ path: "/identity/users/current" }, generation)
}

export async function signup(data: SignupData): Promise<User> {
  const inviteToken = data.invite_token?.trim()
  const captchaToken = data.captcha_token.trim()
  return apiRequest<User>({
    method: "POST",
    path: "/identity/users",
    json: {
      username: data.username,
      email: data.email,
      password: data.password,
      ...(inviteToken ? { invite_token: inviteToken } : {}),
      ...(captchaToken ? { captcha_token: captchaToken } : {}),
    },
    auth: false,
  })
}

export async function bootstrapAuth(): Promise<User> {
  if (!getToken()) await refresh()
  return apiRequest<User>({ path: "/identity/users/current", clearOnUnauthorized: true })
}

export async function logout(): Promise<void> {
  await requestSessionEnd({ method: "POST", path: "/auth/logout" }, true)
}
