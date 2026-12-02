// HSP (HashKey Settlement Platform) mandate layer.
// Implements the published HSP spec (hashkey-merchant docs, docs/en):
//  - Cart Mandate contents (AP2-aligned, x402 v2 method_data)
//  - cart_hash = SHA-256 of Canonical JSON (RFC 8785) over contents
//  - merchant_authorization = ES256K JWT carrying cart_hash
//  - HMAC-SHA256 request signing for the Merchant Gateway (QA host for testnet)
// MandateGuard binds its on-chain approval to cart_hash as the termsHash, so the
// guard's decision and HSP's mandate identity are the same bytes.

import { createHash, createHmac, randomBytes } from "node:crypto";
import { secp256k1 } from "@noble/curves/secp256k1.js";

export const HSP_TESTNET = {
  gateway: "https://merchant-qa.hashkeymerchant.com",
  chainId: 133,
  network: "hashkey-testnet",
  usdc: "0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6", // HSP testnet USDC (EIP-3009)
  usdt: "0x372325443233fEbaC1F6998aC750276468c83CC6",
};

export const HSP_MAINNET = {
  gateway: "https://hsp.hashkey.com",
  chainId: 177,
  network: "hashkey",
  usdc: "0x054ed45810DbBAb8B27668922D110669c9D88D0a",
  usdt: "0xf1b50ed67a9e2cc94ad3c477779e2d4cbfff9029",
};

// ---------- Canonical JSON (RFC 8785 subset used by HSP) ----------

export function canonicalJSON(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(canonicalJSON).join(",") + "]";
  const keys = Object.keys(value).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalJSON(value[k])).join(",") + "}";
}

export function sha256Hex(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export function cartHashOf(contents) {
  return sha256Hex(canonicalJSON(contents));
}

// ---------- Cart Mandate ----------

/**
 * Build HSP Cart Mandate contents for an agent-to-agent payment.
 * The receiving agent (merchant side) issues these terms; the Payment Agent
 * proposes them to MandateGuard before signing anything.
 */
export function buildCartContents({ orderId, payTo, amountUsd, label, token = HSP_TESTNET.usdc, coin = "USDC", chainId = 133, network = "hashkey-testnet", merchantName = "MandateGuard Demo Agent", expiryMinutes = 120 }) {
  const expiry = new Date(Date.now() + expiryMinutes * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z");
  return {
    id: orderId,
    user_cart_confirmation_required: true,
    payment_request: {
      method_data: [
        {
          supported_methods: "https://www.x402.org/",
          data: {
            x402Version: 2,
            network,
            chain_id: chainId,
            contract_address: token,
            pay_to: payTo,
            coin,
          },
        },
      ],
      details: {
        id: `PAY-${orderId}`,
        display_items: [{ label, amount: { currency: "USD", value: amountUsd } }],
        total: { label: "Total", amount: { currency: "USD", value: amountUsd } },
      },
    },
    cart_expiry: expiry,
    merchant_name: merchantName,
  };
}

// ---------- ES256K JWT (merchant_authorization) ----------

function b64url(buf) {
  return Buffer.from(buf).toString("base64url");
}

export function signMerchantAuthorization({ merchantName, cartHash, privateKeyHex }) {
  const header = { alg: "ES256K", typ: "JWT" };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: merchantName,
    sub: merchantName,
    aud: "HashkeyMerchant",
    iat: now,
    exp: now + 3600,
    jti: `JWT-${now}-${randomBytes(4).toString("hex")}`,
    cart_hash: cartHash,
  };
  const signingInput = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const digest = createHash("sha256").update(signingInput, "utf8").digest();
  const key = privateKeyHex.startsWith("0x") ? privateKeyHex.slice(2) : privateKeyHex;
  const sig = secp256k1.sign(digest, key); // compact r||s, low-s by default in noble
  return `${signingInput}.${b64url(sig.toCompactRawBytes())}`;
}

// ---------- HMAC gateway client ----------

export function hmacHeaders({ appKey, appSecret, method, path, query = "", body = null }) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const nonce = randomBytes(16).toString("hex");
  const bodyHash = body === null ? "" : sha256Hex(canonicalJSON(body));
  const message = `${method}\n${path}\n${query}\n${bodyHash}\n${timestamp}\n${nonce}`;
  const signature = createHmac("sha256", appSecret).update(message, "utf8").digest("hex");
  return {
    "Content-Type": "application/json",
    "X-App-Key": appKey,
    "X-Signature": signature,
    "X-Timestamp": timestamp,
    "X-Nonce": nonce,
  };
}

/**
 * Create a one-time HSP order on the QA gateway. Requires merchant onboarding
 * credentials (app_key/app_secret from the HSP console; see README for the
 * onboarding state). Returns the gateway response JSON.
 */
export async function createHspOrder({ contents, merchantPrivateKeyHex, appKey, appSecret, gateway = HSP_TESTNET.gateway }) {
  const cartHash = cartHashOf(contents);
  const merchantAuthorization = signMerchantAuthorization({
    merchantName: contents.merchant_name,
    cartHash,
    privateKeyHex: merchantPrivateKeyHex,
  });
  const body = { cart_mandate: { contents, merchant_authorization: merchantAuthorization } };
  const path = "/api/v1/merchant/orders";
  const headers = hmacHeaders({ appKey, appSecret, method: "POST", path, body });
  const res = await fetch(`${gateway}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
  return { status: res.status, json: await res.json().catch(() => null), cartHash };
}
