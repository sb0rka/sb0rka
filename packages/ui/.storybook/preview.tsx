import { useEffect, useRef, type ReactNode } from "react"
import type { Preview } from "@storybook/react-vite"
import { A11yLabelsProvider } from "../src/components/a11y-labels"
import { ConfirmDialogProvider } from "../src/components/confirm-dialog-provider"
import { ThemeProvider, useTheme } from "../src/components/theme-provider"
import { ToastProvider } from "../src/components/toast-provider"
import { TooltipProvider } from "../src/components/ui/tooltip"
import "./preview.css"

type ThemeChoice = "light" | "dark" | "system"

// ThemeProvider reads localStorage before defaultTheme, and ThemeToggle writes
// the theme itself. Follow only toolbar changes so those two do not fight.
function ThemeSync({
  theme,
  children,
}: {
  theme: ThemeChoice
  children: ReactNode
}) {
  const { theme: current, setTheme } = useTheme()
  const currentRef = useRef(current)
  currentRef.current = current

  useEffect(() => {
    if (currentRef.current !== theme) setTheme(theme)
  }, [setTheme, theme])

  return children
}

const preview: Preview = {
  parameters: {
    layout: "fullscreen",
  },
  globalTypes: {
    theme: {
      description: "Color theme",
      toolbar: {
        title: "Theme",
        icon: "circlehollow",
        items: [
          { value: "light", title: "Light" },
          { value: "dark", title: "Dark" },
          { value: "system", title: "System" },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: "light",
  },
  decorators: [
    (Story, context) => {
      const theme = (context.globals.theme ?? "light") as ThemeChoice
      return (
        <A11yLabelsProvider>
          <ThemeProvider
            defaultTheme={theme}
            // Separate from the console key so the playground does not rewrite the app theme.
            storageKey="sb0rka-storybook-theme"
          >
            <ThemeSync theme={theme}>
              <ToastProvider>
                <ConfirmDialogProvider>
                  <TooltipProvider>
                    <div className="min-h-[100dvh] bg-background p-6 text-foreground">
                      <Story />
                    </div>
                  </TooltipProvider>
                </ConfirmDialogProvider>
              </ToastProvider>
            </ThemeSync>
          </ThemeProvider>
        </A11yLabelsProvider>
      )
    },
  ],
}

export default preview
