import "server-only";
import crypto from "node:crypto";

export type PresenceChallengePayload = {
  kind: "mobile_verify" | "office_qr";
  nonce: string;
  userId: string | null;
  orgId: string;
  officeId: string | null;
  attendanceId: string | null;
  iat: number;
  exp: number;
};

type ChallengeRecord = {
  payload: PresenceChallengePayload;
  status: "pending" | "verified" | "expired";
  verifiedAt?: string;
  verifiedDistanceM?: number;
  verifiedAccuracyM?: number;
  verifiedOfficeName?: string;
  verifiedLat?: number;
  verifiedLng?: number;
};

// Bounded single-process challenge store (prevents replay & supports instant laptop status polling/sync)
const challengeStore = new Map<string, ChallengeRecord>();

function getSigningSecret(): string {
  return (
    process.env.PROLX_CHALLENGE_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "prolx-presence-challenge-fallback-key"
  );
}

function pruneExpired() {
  const now = Date.now();
  challengeStore.forEach((rec, nonce) => {
    if (now > rec.payload.exp + 10 * 60_000) {
      challengeStore.delete(nonce);
    }
  });
}

export function createPresenceChallenge(params: {
  kind: "mobile_verify" | "office_qr";
  userId: string | null;
  orgId: string;
  officeId?: string | null;
  attendanceId?: string | null;
  ttlSeconds?: number;
}): { token: string; payload: PresenceChallengePayload } {
  pruneExpired();
  const now = Date.now();
  const ttlMs = (params.ttlSeconds ?? 300) * 1000; // default 5 minutes
  const payload: PresenceChallengePayload = {
    kind: params.kind,
    nonce: crypto.randomBytes(16).toString("hex"),
    userId: params.userId,
    orgId: params.orgId,
    officeId: params.officeId ?? null,
    attendanceId: params.attendanceId ?? null,
    iat: now,
    exp: now + ttlMs,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  challengeStore.set(payload.nonce, { payload, status: "pending" });
  return { token: `${encoded}.${sig}`, payload };
}

export function verifyPresenceChallengeToken(token: string): {
  valid: boolean;
  expired?: boolean;
  payload?: PresenceChallengePayload;
  record?: ChallengeRecord;
  error?: string;
} {
  pruneExpired();
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false, error: "Malformed verification token." };

  const [encoded, providedSig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(providedSig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: "Invalid verification signature." };
  }

  let payload: PresenceChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    return { valid: false, error: "Corrupted verification payload." };
  }

  if (!payload?.nonce || !payload?.orgId || !payload?.exp) {
    return { valid: false, error: "Incomplete verification payload." };
  }

  const record = challengeStore.get(payload.nonce);
  if (Date.now() > payload.exp) {
    if (record) record.status = "expired";
    return { valid: false, expired: true, payload, record, error: "Verification challenge has expired. Generate a new one." };
  }

  return { valid: true, payload, record };
}

export function markChallengeVerified(
  nonce: string,
  details: {
    distanceM: number;
    accuracyM: number;
    officeName: string;
    lat: number;
    lng: number;
  }
): boolean {
  const existing = challengeStore.get(nonce);
  if (existing && existing.status === "verified") {
    return false; // Replay rejected
  }
  if (existing) {
    existing.status = "verified";
    existing.verifiedAt = new Date().toISOString();
    existing.verifiedDistanceM = details.distanceM;
    existing.verifiedAccuracyM = details.accuracyM;
    existing.verifiedOfficeName = details.officeName;
    existing.verifiedLat = details.lat;
    existing.verifiedLng = details.lng;
    return true;
  }
  return true;
}

export function getChallengeStatus(token: string) {
  const checked = verifyPresenceChallengeToken(token);
  if (!checked.payload) {
    return { status: "invalid" as const, error: checked.error };
  }
  const rec = checked.record;
  if (rec?.status === "verified") {
    return {
      status: "verified" as const,
      verifiedAt: rec.verifiedAt,
      distanceM: rec.verifiedDistanceM,
      accuracyM: rec.verifiedAccuracyM,
      officeName: rec.verifiedOfficeName,
      lat: rec.verifiedLat,
      lng: rec.verifiedLng,
      expiresAt: new Date(checked.payload.exp).toISOString(),
    };
  }
  if (checked.expired) {
    return { status: "expired" as const, error: checked.error };
  }
  return {
    status: "pending" as const,
    expiresAt: new Date(checked.payload.exp).toISOString(),
  };
}
