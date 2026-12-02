import { KameleoLocalApiClient } from "@kameleo/local-api-client";
import { Builder } from "selenium-webdriver";

// This is the port the Kameleo Engine is listening on. Default value is 5050, but can be overridden in appsettings.json file
const kameleoPort = process.env["KAMELEO_PORT"] ?? 5050;
const kameleoEngineUri = `http://localhost:${kameleoPort}`;

// Initialize the Kameleo client
const client = new KameleoLocalApiClient({ basePath: kameleoEngineUri });
await client.verifyEngineReady();

// Search one of the fingerprints
const fingerprints = await client.fingerprint.searchFingerprints(undefined, undefined, "firefox");

// Create a new profile with recommended settings
// Choose one of the fingerprints
/** @type {import("@kameleo/local-api-client").CreateProfileRequest} */
const createProfileRequest = {
    fingerprintId: fingerprints[0].id,
    name: "manage cookies example",
};
const profile = await client.profile.createProfile(createProfileRequest);

// Start the Kameleo profile and connect to the profile using WebDriver protocol
const builder = new Builder().usingServer(`http://localhost:${kameleoPort}/webdriver`).withCapabilities({
    "kameleo:profileId": profile.id,
    browserName: "Kameleo",
});
const driver = await builder.build();

try {
    // Navigate to a site which give you cookies
    await driver.get("https://www.nytimes.com");
    await driver.sleep(5_000);

    await driver.get("https://whoer.net");
    await driver.sleep(5_000);

    await driver.get("https://www.youtube.com");
    await driver.sleep(5_000);
} finally {
    // Quit the WebDriver session
    await driver.quit();

    // Stop the profile
    await client.profile.stopProfile(profile.id);
}

// You can list all of your cookies
const cookieList = await client.cookie.listCookies(profile.id);
console.log("The cookies of the profile: ", cookieList);

// You can modify cookie or you can add new
const newCookie = cookieList[0];
newCookie.value = "123";
const modifiedCookies = new Array(newCookie);
await client.cookie.addCookies(profile.id, modifiedCookies);

// You can delete all cookies of the profile
await client.cookie.deleteCookies(profile.id);
