import {
    type BrowserSettings,
    type CreateProfileRequest,
    JunglefoxHelper,
    KameleoLocalApiClient,
    type ProfileResponse,
    type ProxyChoice,
} from "@kameleo/local-api-client";
import { type BrowserContext, type BrowserContextOptions, test as base } from "@playwright/test";
import assert from "assert";
import { randomInt } from "crypto";

import { kameleo, proxy } from "../config.ts";
import { generateVideoName } from "./common.ts";

function getProxyOverride(): ProxyChoice | undefined {
    if (!proxy.override) {
        return undefined;
    } else if (proxy.override === "none") {
        return { value: "none" };
    }

    const url = new URL(proxy.override);
    assert.ok(["http:", "https:", "socks5:", "socks5h:"].includes(url.protocol), `Unsupported PROXY_OVERRIDE protocol: ${url.protocol}`);
    const isSocks = url.protocol.startsWith("socks5");
    return {
        value: isSocks ? "socks5" : "http",
        extra: {
            host: url.hostname,
            port: Number(url.port || (isSocks ? 1080 : url.protocol === "https:" ? 443 : 80)),
            id: url.username ? decodeURIComponent(url.username) : undefined,
            secret: url.password ? decodeURIComponent(url.password) : undefined,
        },
    };
}

function getProxy(type: "http" | "socks5" = "http"): ProxyChoice {
    const override = getProxyOverride();
    if (override) {
        console.log("using PROXY_OVERRIDE");
        return override;
    }

    const sessionId = Array.from({ length: 6 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[randomInt(0, 36)]).join("");
    console.log(`using proxy with session id ${sessionId}`);
    return {
        value: type,
        extra: {
            host: "network.joinmassive.com",
            port: type === "http" ? 65534 : 65533,
            id: `${proxy.username}-sessionmode-norotate-session-${sessionId}`,
            secret: proxy.password,
        },
    };
}

export interface ConfiguredContextOptions {
    useKameleo?: boolean;
    browserProduct: string;
    osFamily?: string;
    deviceType: string;
    profileOptions?: Omit<CreateProfileRequest, "fingerprintId">;
    browserSettings?: BrowserSettings;
}

export const testWithConfiguredContext = base.extend<ConfiguredContextOptions>({
    useKameleo: [true, { option: true }],
    browserProduct: ["chrome", { option: true }],
    osFamily: [undefined, { option: true }],
    deviceType: ["desktop", { option: true }],
    profileOptions: [undefined, { option: true }],
    browserSettings: [undefined, { option: true }],
    context: async ({ playwright, browserProduct, osFamily, deviceType, browserSettings, useKameleo, profileOptions }, use, testInfo) => {
        // setup
        const kameleoClient = new KameleoLocalApiClient({ basePath: `http://localhost:${kameleo.port}` });
        let profile: ProfileResponse | undefined;
        let context: BrowserContext;

        const videoSize = { width: 1280, height: 720 };
        const commonContextOptions: BrowserContextOptions = {
            recordVideo: { dir: "videos", size: videoSize },
            // set for video recording here, set to null for the best anti-detect performance
            viewport: videoSize,
            locale: undefined,
        };

        if (useKameleo) {
            const fingerprints = await kameleoClient.fingerprint.searchFingerprints(deviceType, osFamily, browserProduct);
            assert.ok(fingerprints.length > 0, `no fingerprint was found for ${JSON.stringify({ deviceType, osFamily, browserProduct })}`);
            const fingerprintId = fingerprints[0].id;
            console.log(`using fingerprint ${fingerprintId} for test ${testInfo.title} - ${browserProduct} #${testInfo.retry + 1}`);

            profile = await kameleoClient.profile.createProfile({
                fingerprintId: fingerprintId,
                proxy: getProxy(),
                ...profileOptions,
            });

            // Kameleo must be started before Playwright attaches to the browser context
            await kameleoClient.profile.startProfile(profile.id, browserSettings);
            const browserWSEndpoint = `ws://localhost:${kameleo.port}/playwright/${profile.id}`;

            if (browserProduct === "firefox") {
                context = await playwright.firefox.launchPersistentContext("", {
                    ...commonContextOptions,
                    executablePath: JunglefoxHelper.getBridgePath(),
                    args: JunglefoxHelper.getBridgeArgs(kameleoClient, profile),
                    timeout: 90_000,
                });
            } else {
                const browser = await playwright.chromium.connectOverCDP(browserWSEndpoint, {
                    timeout: 90_000,
                    noDefaults: true,
                });
                // here, we create a new context for the simplest Playwright video recording setup
                // but for the best masking, we recommend using the existing default context via browser.contexts()[0]
                context = await browser.newContext(commonContextOptions);
            }
        } else {
            // Plain Playwright run without Kameleo (headful for debugging)
            const browserType = browserProduct === "firefox" ? playwright.firefox : playwright.chromium;
            const browser = await browserType.launch({ headless: false });
            context = await browser.newContext(commonContextOptions);
        }

        // execute
        await use(context);

        // teardown
        await context.close();

        if (profile) {
            try {
                await kameleoClient.profile.stopProfile(profile.id);
                await kameleoClient.profile.deleteProfile(profile.id);
            } catch {
                // ignore
            }
        }
    },
    page: async ({ page }, use, testInfo) => {
        // setup
        const video = page.video();

        await page.addInitScript(() => {
            // @ts-expect-error - Playwright binding will cause leak
            delete window.__playwright__binding__;
            // @ts-expect-error - Playwright binding will cause leak
            delete window.__pwInitScripts;
            // @ts-expect-error - Playwright builtins will cause leak
            delete window.__playwright_builtins__;
        });

        // execute
        await use(page);

        // teardown
        if (!page.isClosed()) {
            await page.close();
        }

        if (video) {
            const filename = generateVideoName(testInfo.title, testInfo.project.name, testInfo.status);

            await video.saveAs(`videos/${filename}`);
            await video.delete();
        }
    },
});

export { testWithConfiguredContext as test };
export * from "@playwright/test";
