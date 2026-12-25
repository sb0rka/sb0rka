import { useRef, useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useAuth } from "@/features/auth/auth-provider"
import { getAuthGeneration, getToken } from "@/lib/auth-store"
import { credentialAbort } from "@/lib/use-credential-scope"
import { changePassword, getUser, updateProfile, deactivateAccount } from "./api"
import type { PasswordChange, User, ProfileUpdate } from "./api"
import { userKeys } from "./queries"

export function useUser() {
  const { isAuthenticated } = useAuth()

  return useQuery<User>({
    queryKey: userKeys.current,
    queryFn: getUser,
    enabled: isAuthenticated,
  })
}

export function useUpdateProfile() {
  const qc = useQueryClient()

  return useMutation({
    mutationFn: (fields: ProfileUpdate) => updateProfile(fields),
    onMutate: async (fields) => {
      await qc.cancelQueries({ queryKey: userKeys.current })
      const previous = qc.getQueryData<User>(userKeys.current)

      qc.setQueryData<User>(userKeys.current, (old) => {
        if (!old) return old
        return {
          ...old,
          ...(fields.username !== undefined && { username: fields.username }),
          ...(fields.email !== undefined && { email: fields.email }),
          ...(fields.phone !== undefined && { phone: Number(fields.phone) }),
        }
      })

      return { previous }
    },
    onError: (_err, _fields, context) => {
      if (context?.previous) {
        qc.setQueryData(userKeys.current, context.previous)
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: userKeys.current })
    },
  })
}

export function useChangePassword() {
  const inFlight = useRef(false)
  const [isPending, setIsPending] = useState(false)

  async function mutateAsync(data: PasswordChange) {
    if (inFlight.current) throw credentialAbort()
    const generation = getAuthGeneration()
    inFlight.current = true
    setIsPending(true)
    try {
      await changePassword(data)
      // Password changes intentionally clear the session before returning.
      if (getToken() || getAuthGeneration() !== generation + 1) throw credentialAbort()
      window.location.replace("/login?password_changed=1")
    } catch (error) {
      if (getAuthGeneration() !== generation) throw credentialAbort()
      throw error
    } finally {
      inFlight.current = false
      setIsPending(false)
    }
  }

  return { mutateAsync, isPending }
}

export function useDeactivateAccount() {
  return useMutation({
    mutationFn: deactivateAccount,
    onSuccess: () => {
      window.location.replace("/login")
    },
  })
}
