import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import preset from "../tailwind-preset.js"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")

/** @type {import('tailwindcss').Config} */
export default {
  presets: [preset],
  content: [
    resolve(root, "src/**/*.{ts,tsx}"),
    resolve(root, ".storybook/**/*.{ts,tsx}"),
  ],
}
