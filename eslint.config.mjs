import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    // planner is pure logic: it must not depend on ai, bot, app, db (docs/03 §2).
    files: ["src/planner/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/ai/*", "@/bot/*", "@/app/*", "@/db/*", "@/channels/*"],
              message: "planner must stay pure (docs/03 §2).",
            },
            {
              group: ["../ai/*", "../bot/*", "../app/*", "../db/*", "../channels/*"],
              message: "planner must stay pure (docs/03 §2).",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
