import type { ComponentType } from "react"
import { Mail } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Button,
  buttonPressClass,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@sb0rka/ui"

function contactUrl(raw: string | undefined): string | null {
  const value = raw?.trim()
  if (!value) return null
  try {
    const url = new URL(value)
    if (["https:", "http:", "mailto:"].includes(url.protocol)) return url.toString()
    return null
  } catch {
    return null
  }
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-foreground" aria-hidden>
      <path
        fill="currentColor"
        d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"
      />
    </svg>
  )
}

function MaxIcon() {
  return (
    <svg viewBox="0 0 100 100" className="h-5 w-5 shrink-0 text-foreground" aria-hidden>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M50.757 0.262C78.293 0.262 99.886 22.597 99.886 50.147C99.886 77.697 77.607 99.49 51.021 99.49C41.586 99.49 37.014 98.162 29.65 92.947C29.143 92.59 28.45 92.683 28.021 93.14C22.357 99.183 7.85 103.426 7.186 95.176C7.186 80.79 0 71.447 0 49.876C0 21.555 23.221 0.262 50.757 0.262ZM51.529 24.812C38.464 24.126 28.264 33.197 26.014 47.383C24.15 59.133 27.45 73.455 30.279 74.176C31.479 74.483 34.357 72.276 36.457 70.297C36.85 69.926 37.45 69.862 37.907 70.147C41.179 72.147 44.879 73.647 48.957 73.862C62.371 74.562 74.257 64.062 74.964 50.647C75.664 37.233 64.943 25.505 51.529 24.805V24.812Z"
      />
    </svg>
  )
}

function mailLabel(href: string): string {
  const url = new URL(href)
  if (url.protocol !== "mailto:") return href
  return decodeURIComponent(url.pathname)
}

export function ContactFormButton() {
  const { t } = useTranslation()
  const mailHref = contactUrl(import.meta.env.VITE_CONTACT_FORM_URL)
  const tgBotHref = contactUrl(import.meta.env.VITE_TG_BOT_URL)
  const maxBotHref = contactUrl(import.meta.env.VITE_MAX_BOT_URL)
  if (!mailHref && !tgBotHref && !maxBotHref) return null

  const channels = [
    tgBotHref
      ? {
          href: tgBotHref,
          name: "Telegram",
          icon: TelegramIcon,
        }
      : null,
    maxBotHref
      ? {
          href: maxBotHref,
          name: "Max",
          icon: MaxIcon,
        }
      : null,
  ].flatMap((channel) => (channel ? [channel] : []))

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full"
          aria-label={t("header.contactsTitle")}
        >
          <Mail className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">{t("header.contactsTitle")}</DialogTitle>
          <DialogDescription>{t("header.contactsHint")}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4 px-6 pb-6">
          {channels.length > 0 ? (
            <div
              className={cn("grid gap-3", channels.length > 1 ? "grid-cols-2" : "grid-cols-1")}
            >
              {channels.map((channel) => {
                const Icon: ComponentType = channel.icon
                return (
                  <a
                    key={channel.name}
                    href={channel.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-3 hover:bg-muted",
                      buttonPressClass,
                    )}
                  >
                    <Icon />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-foreground">
                        {channel.name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {t("header.support")}
                      </span>
                    </span>
                  </a>
                )
              })}
            </div>
          ) : null}
          {mailHref ? (
            <a
              href={mailHref}
              target={mailHref.startsWith("mailto:") ? undefined : "_blank"}
              rel={mailHref.startsWith("mailto:") ? undefined : "noopener noreferrer"}
              className={cn(
                "inline-flex w-fit items-center mx-auto gap-2 text-sm text-foreground hover:underline",
                buttonPressClass,
              )}
            >
              <Mail className="h-4 w-4 shrink-0" />
              <span>{mailLabel(mailHref)}</span>
            </a>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
