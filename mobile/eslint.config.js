// Lint for the phone app. Its main job is catching React mistakes that
// TypeScript cannot see, such as a hook called after an early return.
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  {
    rules: {
      // Loading data in an effect and resetting state when a key changes are
      // deliberate here; this rule flags every such place.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  { ignores: ["dist/*", "node_modules/*"] },
]);
