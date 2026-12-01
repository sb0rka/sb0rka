import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import { defineMain } from "@storybook/react-vite/node"
import type { AcceptedPlugin } from "postcss"
import type { PluginOption } from "vite"

const require = createRequire(import.meta.url)
const tailwindcss = require("tailwindcss") as (options: {
  config: string
}) => AcceptedPlugin

const tailwindConfigPath = fileURLToPath(
  new URL("./tailwind.config.js", import.meta.url),
)

const libPluginNames = new Set(["vite:dts", "copy-theme-css"])

function dropLibPlugins(plugins: PluginOption[] | undefined): PluginOption[] {
  return (plugins ?? []).flatMap((plugin): PluginOption[] => {
    if (!plugin) return []
    if (Array.isArray(plugin)) return dropLibPlugins(plugin)
    if (
      typeof plugin === "object" &&
      "name" in plugin &&
      libPluginNames.has(String(plugin.name))
    ) {
      return []
    }
    return [plugin]
  })
}

export default defineMain({
  stories: ["../src/**/*.stories.@(ts|tsx)"],
  addons: ["@storybook/addon-a11y"],
  framework: "@storybook/react-vite",
  async viteFinal(viteConfig) {
    // The package Vite config builds a library. Storybook needs an app build,
    // and the dts/css copy plugins would write into dist.
    viteConfig.plugins = dropLibPlugins(viteConfig.plugins)
    viteConfig.css ??= {}
    viteConfig.css.postcss = {
      plugins: [tailwindcss({ config: tailwindConfigPath })],
    }
    viteConfig.build ??= {}
    delete viteConfig.build.lib
    const rollupOptions = viteConfig.build.rollupOptions
    if (rollupOptions && !Array.isArray(rollupOptions)) {
      delete rollupOptions.external
      delete rollupOptions.output
    }
    return viteConfig
  },
})
