/** Proxy utilities that provide configurability and a proxy session for each test */

import type { ProxyChoice } from "@kameleo/local-api-client";
import assert from "assert";
import { randomInt } from "crypto";

import { proxy } from "../config.ts";

export function getProxy(browserProduct: string): ProxyChoice {
    const isJunglefox = browserProduct === "firefox";
    const defaultProxy = "http://{{username}}-sessionmode-norotate-session-{{sessionId}}:{{password}}@network.joinmassive.com:65534";
    const proxyString = (isJunglefox ? proxy.stringJunglefox : undefined) ?? proxy.string ?? defaultProxy;
    const result = parseProxyString(proxyString);
    console.log(`Using proxy with type=${result.value} host=${result.extra?.host}`);
    return result;
}

function generateProxySessionId(): string {
    const sessionId = Array.from({ length: 6 }, () => "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"[randomInt(0, 36)]).join("");
    console.log(`using proxy with session id ${sessionId}`);
    return sessionId;
}

function parseProxyString(proxyString: string): ProxyChoice {
    if (proxyString === "none") {
        return { value: "none" };
    }

    let sessionId: string | undefined;
    let sessionPort: string | undefined;
    const proxyStringResolved = proxyString
        .replaceAll("{{sessionId}}", () => (sessionId ??= generateProxySessionId()))
        .replaceAll("{{sessionPort}}", () => (sessionPort ??= randomInt(10001, 63001).toString()))
        .replaceAll("{{username}}", () => encodeURIComponent(proxy.username))
        .replaceAll("{{password}}", () => encodeURIComponent(proxy.password));

    const url = new URL(proxyStringResolved);
    assert.ok(["http:", "https:", "socks5:", "socks5h:"].includes(url.protocol), `Unsupported protocol: ${url.protocol}`);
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
