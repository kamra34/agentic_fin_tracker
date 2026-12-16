#!/usr/bin/env node
// Runs Expo's build tool (eas) for an app that has never been built, without a
// person at the keyboard. Only needed for the FIRST build of a new app; this
// app's first build was made with it on 2026-11-24, and every later build can
// use plain `eas build --non-interactive`. Kept for the owner's next new app.
//
//   npm install --no-save eas-cli        (anywhere; or set EAS_CLI_DIR)
//   EXPO_TOKEN=... EAS_NO_VCS=1 EAS_PROJECT_ROOT=$PWD \
//     node scripts/eas-first-build.js build --platform ios --profile production --non-interactive --no-wait
//
// It reaches into eas-cli's internals (written against eas-cli 27.11.0), so a
// newer eas-cli may have moved them; it then fails at start-up, before anything
// is changed.
//
// In an unattended run the tool refuses to set up signing for a new app: it
// wants a person to confirm "reuse the certificate and Apple key this account
// already has". This wrapper gives that answer. It changes nothing else:
//   1. it assigns the account's one App Store Connect API key to the new app
//      (the tool's own "assign an existing key" action),
//   2. it signs in to Apple with that key (the tool's own function),
//   3. when the app has no signing certificate yet, it picks the account's
//      valid one, as the interactive prompt would offer.
// The tool then registers the app identifier and creates the signing profile
// itself. No secret is printed or written to disk here.
const path = require("path");
// Where eas-cli is installed: EAS_CLI_DIR, or wherever Node finds it from the current folder.
const base = process.env.EAS_CLI_DIR ?? path.dirname(require.resolve("eas-cli/package.json", { paths: [process.cwd(), __dirname] }));
const at = (file) => require(path.join(base, "build", file));

const { SetUpTargetBuildCredentials } = at("credentials/ios/actions/SetUpTargetBuildCredentials");
const { SetUpDistributionCertificate } = at("credentials/ios/actions/SetUpDistributionCertificate");
const { AssignAscApiKey } = at("credentials/ios/actions/AssignAscApiKey");
const keys = at("credentials/ios/actions/AscApiKeyUtils");
const { AppleTeamType } = at("credentials/ios/appstore/authenticateTypes");

const say = (text) => console.log(`[first-build] ${text}`);

const setUpTarget = SetUpTargetBuildCredentials.prototype.runAsync;
SetUpTargetBuildCredentials.prototype.runAsync = async function (ctx) {
  const { app } = this.options;
  if (ctx.nonInteractive && !ctx.appStore.authCtx) {
    const assigned = await keys.resolveAscApiKeyForAppCredentialsAsync({ graphqlClient: ctx.graphqlClient, app });
    if (!assigned) {
      const onAccount = await keys.getAscApiKeysFromAccountAsync(ctx, app.account);
      const teamKeys = onAccount.filter((key) => key.issuerIdentifier);
      if (teamKeys.length !== 1) {
        throw new Error(`Expected exactly one App Store Connect team key on the account, found ${teamKeys.length}. Not choosing one by guesswork.`);
      }
      say(`assigning the account's App Store Connect key ${teamKeys[0].keyIdentifier} to ${app.bundleIdentifier}`);
      await new AssignAscApiKey(app).runAsync(ctx, teamKeys[0], keys.AppStoreApiKeyPurpose.SUBMISSION_SERVICE);
    }
    const ok = await keys.tryAuthenticateAppStoreWithEasAscApiKeyAsync(ctx, app, AppleTeamType.COMPANY_OR_ORGANIZATION);
    say(ok ? "signed in to Apple with the stored key" : "could NOT sign in to Apple with the stored key");
  }
  return await setUpTarget.call(this, ctx);
};

const nonInteractiveCert = SetUpDistributionCertificate.prototype.runNonInteractiveAsync;
SetUpDistributionCertificate.prototype.runNonInteractiveAsync = async function (ctx, currentCertificate) {
  if (!currentCertificate && ctx.appStore.authCtx) {
    const valid = await this.getValidDistCertsAsync(ctx);
    if (valid.length > 0) {
      say(`reusing the account's distribution certificate (serial ${String(valid[0].serialNumber).slice(0, 8)}…, valid until ${String(valid[0].validityNotAfter).slice(0, 10)})`);
      return valid[0];
    }
    say("the account has no valid distribution certificate to reuse");
  }
  return await nonInteractiveCert.call(this, ctx, currentCertificate);
};

(async () => {
  const oclif = require(require.resolve("@oclif/core", { paths: [base] }));
  await oclif.execute({ dir: path.join(base, "bin") });
})().catch((error) => {
  // oclif reports its own errors; this is for anything thrown before it starts.
  console.error(error);
  process.exit(1);
});
